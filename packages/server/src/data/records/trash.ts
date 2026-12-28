import type { Id, StoredRecord } from '@sharetable/shared';
import { linkRows, sideOf } from '../memory/linkRows.ts';
import type { LinkRow } from '../memory/linkRows.ts';
import { linkFieldsOf, linkFieldsTo } from '../memory/schema.ts';
import type { LinkField, TableSchema } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { loadTrashed } from '../memory/tables.ts';
import { linkedIds, removeFromCell, reverseOf } from './links.ts';

type RecordId = Id<'record'>;

/** Moves records to the trash. The rows of their links stay, so restoring brings them back; the cells of other records lose them now. */
export function trashRecords(stage: Stage, table: TableSchema, ids: readonly RecordId[]): void {
  const gone = new Set(ids);
  const holders = linkFieldsTo(stage.schema, table.id).map((field) => ({ field, records: stage.linking(field, gone) }));
  for (const id of gone) stage.trash(table.id, id);
  for (const { field, records } of holders) for (const id of records) if (!gone.has(id)) removeFromCell(stage, field, id, gone, false);
}

/** Records from the trash with the links they would get back. `find` tells which are there. */
export function readTrashed(stage: Stage, table: TableSchema, ids: readonly RecordId[]): Map<RecordId, StoredRecord> {
  const records = new Map<RecordId, StoredRecord>();
  for (const id of ids) {
    const record = loadTrashed(stage.db, table, id);
    if (record) records.set(id, record);
  }
  for (const record of records.values()) {
    for (const field of linkFieldsOf(table)) {
      const linked = linkRows(stage.db, field, record.id).map((row) => row.id).filter((id) => records.has(id) || stage.record(field.options.tableId, id));
      if (linked.length > 0) record.cells[field.id] = linked;
    }
  }
  return records;
}

export interface EmptiedLink { recordId: RecordId; fieldId: Id<'field'> }

/**
 * Brings records back with their links. A link that takes one record and was used otherwise in the meantime is not taken away again:
 * it stays out for the restored record, and the answer names record and field.
 */
export function restoreRecords(stage: Stage, table: TableSchema, records: ReadonlyMap<RecordId, StoredRecord>): EmptiedLink[] {
  for (const record of records.values()) stage.restore(record);
  const emptied: EmptiedLink[] = [];
  // Fields of this table, and those of other tables that point here without having a field on this side.
  const oneWay = linkFieldsTo(stage.schema, table.id).filter((field) => field.options.reverseFieldId === null);
  for (const field of oneWay) emptied.push(...restoreLinks(stage, field, linksBackTo(stage, field, records)));
  const own = linkFieldsOf(table).filter((field) => !oneWay.includes(field));
  for (const field of own) {
    // Both ends in one table: each pair of fields has the same rows, so one of the two is enough.
    if (field.options.tableId === table.id && field.options.side === 'to') continue;
    const reverse = reverseOf(stage, field);
    const links = [...records.keys()].flatMap((id) => linkRows(stage.db, field, id).map((row) => ({ mine: id, theirs: row.id })));
    if (reverse && field.options.tableId === table.id) links.push(...[...records.keys()].flatMap((id) => linkRows(stage.db, reverse, id).map((row) => ({ mine: row.id, theirs: id }))));
    emptied.push(...restoreLinks(stage, field, links));
  }
  return emptied.filter(({ recordId }) => records.has(recordId));
}
interface Link { mine: RecordId; theirs: RecordId }

/** Links to a restored record through a field that only the other side has. Within one table also those from it. */
function linksBackTo(stage: Stage, field: LinkField, records: ReadonlyMap<RecordId, StoredRecord>): Link[] {
  const { owner } = sideOf(field);
  const to = [...records.keys()].flatMap((id) => prepared(stage.db, 'SELECT from_record_id FROM links WHERE link_field_id = ? AND to_record_id = ?').all(owner, id)
    .map((row) => ({ mine: row['from_record_id'] as RecordId, theirs: id })));
  const from = field.tableId === field.options.tableId ? [...records.keys()].flatMap((id) => linkRows(stage.db, field, id).map((row) => ({ mine: id, theirs: row.id }))) : [];
  return [...from, ...to];
}

function restoreLinks(stage: Stage, field: LinkField, found: readonly Link[]): EmptiedLink[] {
  const reverse = reverseOf(stage, field);
  const { owner, sql } = sideOf(field);
  const alive = [...new Map(found.map((link) => [`${link.mine} ${link.theirs}`, link])).values()]
    .filter(({ mine, theirs }) => stage.record(field.tableId, mine) && stage.record(field.options.tableId, theirs));
  if (alive.length === 0) return [];
  const isBack = new Set(alive.map(({ mine, theirs }) => `${mine} ${theirs}`));
  // Who holds a "single" cell besides the links that are just coming back.
  const taken = (one: LinkField | undefined, id: RecordId, key: (other: RecordId) => string): boolean => !!one?.options.single && linkedIds(stage, one, id).some((other) => !isBack.has(key(other)));
  const usedMine = new Set<RecordId>();
  const usedTheirs = new Set<RecordId>();
  const lost: Link[] = [];
  // Several records can come back for one "single" cell. The link made last wins.
  for (const link of newestFirst(stage, field, alive)) {
    const { mine, theirs } = link;
    const free = !(field.options.single && usedMine.has(mine)) && !(reverse?.options.single && usedTheirs.has(theirs))
      && !taken(field, mine, (other) => `${mine} ${other}`) && !taken(reverse, theirs, (other) => `${other} ${theirs}`);
    if (free) { usedMine.add(mine); usedTheirs.add(theirs); } else {
      lost.push(link);
      prepared(stage.db, sql.remove).run(owner, mine, theirs);
    }
  }
  for (const id of new Set(alive.map((link) => link.mine))) readCell(stage, field, id);
  if (reverse) for (const id of new Set(alive.map((link) => link.theirs))) readCell(stage, reverse, id);
  return lost.flatMap(({ mine, theirs }) => [{ recordId: mine, fieldId: field.id }, ...(reverse ? [{ recordId: theirs, fieldId: reverse.id }] : [])]);
}
/** New links go to the end of a cell, so the position in the cells that take one link tells which is newer. */
function newestFirst(stage: Stage, field: LinkField, links: readonly Link[]): Link[] {
  const reverse = reverseOf(stage, field);
  if (!field.options.single && !reverse?.options.single) return [...links];
  const known = new Map<string, LinkRow[]>();
  const positionIn = (one: LinkField | undefined, id: RecordId, other: RecordId): number => {
    if (!one?.options.single) return 0;
    const rows = known.get(one.id + id) ?? linkRows(stage.db, one, id);
    known.set(one.id + id, rows);
    return rows.find((row) => row.id === other)?.position ?? 0;
  };
  return links.map((link) => ({ link, at: positionIn(field, link.mine, link.theirs) + positionIn(reverse, link.theirs, link.mine) }))
    .sort((a, b) => b.at - a.at || (a.link.theirs + a.link.mine < b.link.theirs + b.link.mine ? 1 : -1)).map(({ link }) => link);
}
/** The cell as its rows say, in their order. */
function readCell(stage: Stage, field: LinkField, id: RecordId): void {
  stage.setCell(field.tableId, id, field.id, linkRows(stage.db, field, id).map((row) => row.id).filter((other) => stage.record(field.options.tableId, other)), false);
}
