import type { Id } from '@sharetable/shared';
import { linkRows, sideOf } from '../memory/linkRows.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { keepUnseen } from './order.ts';

type RecordId = Id<'record'>;

export const linkedIds = (stage: Stage, field: LinkField, recordId: RecordId): readonly RecordId[] =>
  (stage.record(field.tableId, recordId)?.cells[field.id] ?? []) as RecordId[];
/** undefined: the link has no field on the other side. */
export function reverseOf(stage: Pick<Stage, 'schema'>, field: LinkField): LinkField | undefined {
  const reverse = field.options.reverseFieldId ? stage.schema.fields.get(field.options.reverseFieldId) : undefined;
  return reverse?.type === 'link' ? reverse : undefined;
}

/**
 * The one function that changes who is linked to whom. It works from either side: it writes the rows and the cells of both sides.
 * `wanted` is the complete cell, including links the person can't see. All records in it exist.
 * If the other side takes one link only, the link moves here.
 */
export function setLinks(stage: Stage, field: LinkField, recordId: RecordId, wanted: readonly RecordId[]): void {
  const reverse = reverseOf(stage, field);
  const before = linkedIds(stage, field, recordId);
  const stays = new Set(wanted);
  for (const id of before) if (!stays.has(id)) unlink(stage, field, reverse, recordId, id);
  const linked = new Set(before);
  if (reverse?.options.single) {
    for (const id of wanted) if (!linked.has(id)) for (const holder of linkedIds(stage, reverse, id)) unlink(stage, field, reverse, holder, id);
  }
  writeRows(stage, field, recordId, wanted);
  stage.setCell(field.tableId, recordId, field.id, [...wanted], true);
  if (reverse) for (const id of wanted) if (!linked.has(id)) stage.setCell(reverse.tableId, id, reverse.id, [...linkedIds(stage, reverse, id), recordId], true);
}

function unlink(stage: Stage, field: LinkField, reverse: LinkField | undefined, mine: RecordId, theirs: RecordId): void {
  const { owner, sql } = sideOf(field);
  prepared(stage.db, sql.remove).run(owner, mine, theirs);
  removeFromCell(stage, field, mine, new Set([theirs]), true);
  if (reverse) removeFromCell(stage, reverse, theirs, new Set([mine]), true);
}
/** Only the cell. The row stays, for a record that goes to the trash. */
export function removeFromCell(stage: Stage, field: LinkField, recordId: RecordId, gone: ReadonlySet<RecordId>, edited: boolean): void {
  stage.setCell(field.tableId, recordId, field.id, linkedIds(stage, field, recordId).filter((id) => !gone.has(id)), edited);
}

/** Last position in the cells of other records, once asked for. A cell can have thousands of links, and a request can add 50 to it. */
const ends = new WeakMap<Stage, Map<string, number>>();
function nextPosition(stage: Stage, field: LinkField, theirs: RecordId): number {
  let known = ends.get(stage);
  if (!known) ends.set(stage, known = new Map());
  const { owner, sql } = sideOf(field);
  const key = `${field.id} ${theirs}`;
  const next = (known.get(key) ?? Number(prepared(stage.db, sql.last).get(owner, theirs)?.['position'] ?? 0)) + 1;
  known.set(key, next);
  return next;
}

/** Adds missing rows and gives new positions only where the order changed. Rows to records in the trash keep their place. */
function writeRows(stage: Stage, field: LinkField, recordId: RecordId, wanted: readonly RecordId[]): void {
  const { owner, sql } = sideOf(field);
  const rows = new Map(linkRows(stage.db, field, recordId).map((row) => [row.id, row.position]));
  let last = 0;
  for (const id of keepUnseen([...rows.keys()], wanted, () => true)) {
    const position = rows.get(id);
    if (position === undefined) prepared(stage.db, sql.insert).run(owner, recordId, id, last + 1, nextPosition(stage, field, id));
    else if (position <= last) prepared(stage.db, sql.move).run(last + 1, owner, recordId, id);
    last = position !== undefined && position > last ? position : last + 1;
  }
  // This cell may end at another position now. For the field on the other side it is one of "theirs".
  if (field.options.reverseFieldId) ends.get(stage)?.delete(`${field.options.reverseFieldId} ${recordId}`);
}
