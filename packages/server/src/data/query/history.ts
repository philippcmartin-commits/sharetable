import type { Cause, CellChange, Field, HistoryAnswer, HistoryChange, HistoryEntry, Id, LookupItem, ReadLink, RecordEvent, StoredCell, StoredRecord } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { namedBeside } from '../comments/mentions.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { sameCell } from '../memory/sameCell.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { shown } from './answer.ts';
import { Eyes, linkRules } from './eyes.ts';
import { readableFields } from './fieldNames.ts';
import { readableTable } from './plan.ts';
import { openPlace, sealPlace } from './sealedPlace.ts';
import { visibleRow } from './read.ts';
import type { Reads } from './read.ts';
import { questionTurns } from './turns.ts';

export const HISTORY_PAGE = 50;
const ROWS_AT_ONCE = 200;
export const KINDS = "'recordCreated', 'recordUpdated', 'recordDeleted', 'recordRestored'";

/**
 * What happened to a record, newest first, cut to the fields and linked records the person sees now. A change with nothing left is not
 * mentioned at all, so an answer never says that something was left out. Counts as one record for the read limit.
 */
export async function recordHistory({ store, budget }: Reads, gate: Gate, tableId: Id<'table'>, recordId: Id<'record'>, before?: string): Promise<HistoryAnswer> {
  budget.mustAllow(gate, tableId, 1);
  const turns = questionTurns(gate.actor);
  const found: { seq: number; entry: HistoryEntry }[] = [];
  let from = before === undefined ? Number.MAX_SAFE_INTEGER : openPlace(recordId, before);
  // One more than a page, because "there is more" must mean more that this person can see.
  for (let isDone = false; !isDone && found.length <= HISTORY_PAGE;) {
    store.read(tableId, (stage) => {
      const { table, access } = readableTable(stage, gate, tableId);
      const eyes = new Eyes(stage, gate);
      const record = visibleRow(eyes, tableId, recordId);
      const fields = new Map(readableFields(table, access).map((field) => [field.id, field]));
      const since = new Map([...fields.values()].filter((field) => field.type === 'lookup').map((field) => [field.id, definedAfter(store.db, eyes.stage.schema, field.id)]));
      const rows = prepared(store.db, `SELECT e.seq, e.at, e.kind, e.changes, e.cause, u.name, l.id AS link_id, l.name AS link_name, v.name AS view_link_name
        FROM events e LEFT JOIN users u ON u.id = json_extract(e.cause, '$.userId') LEFT JOIN form_links l ON l.id = json_extract(e.subject, '$.formLinkId')
          LEFT JOIN view_links v ON v.id = json_extract(e.cause, '$.viewLinkId')
        WHERE e.record_id = ? AND e.seq < ? AND e.kind IN (${KINDS}) ORDER BY e.seq DESC LIMIT ?`).all(recordId, from, ROWS_AT_ONCE);
      for (const row of rows) {
        const seq = Number(row['seq']);
        const entry = entryFrom(row, eyes, gate, record, sealPlace(recordId, seq), new Map([...fields].filter(([id]) => seq > (since.get(id) ?? 0))));
        if (entry) found.push({ seq, entry });
      }
      from = Number(rows.at(-1)?.['seq'] ?? 0);
      isDone = rows.length < ROWS_AT_ONCE;
    });
    if (turns.due()) await turns.next();
  }
  budget.take(gate, tableId, 1);
  const page = found.slice(0, HISTORY_PAGE);
  const last = page.at(-1);
  return { entries: page.map(({ entry }) => entry), next: found.length > HISTORY_PAGE && last ? sealPlace(recordId, last.seq) : null };
}
/**
 * The last event before a lookup became what it is now, also through the link and the fields it reads. An older value came from somewhere else.
 * It doesn't say from where, so nobody can tell whether this person was allowed to see it.
 */
function definedAfter(db: Database, schema: BaseSchema, id: Id<'field'>, seen = new Set<Id<'field'>>()): number {
  if (seen.has(id)) return 0;
  seen.add(id);
  const field = schema.fields.get(id);
  const own = Number(prepared(db, 'SELECT defined_after FROM fields WHERE id = ?').get(id)?.['defined_after'] ?? 0);
  if (field?.type !== 'lookup') return own;
  return Math.max(own, definedAfter(db, schema, field.options.linkFieldId, seen), definedAfter(db, schema, field.options.targetFieldId, seen));
}

function entryFrom(row: Row, eyes: Eyes, gate: Gate, record: StoredRecord, id: string, fields: ReadonlyMap<Id<'field'>, Field>): HistoryEntry | null {
  const changes: [string, HistoryChange][] = [];
  for (const [fieldId, change] of Object.entries(JSON.parse(String(row['changes'])) as RecordEvent['changes']) as [Id<'field'>, CellChange][]) {
    const field = fields.get(fieldId);
    const visible = field && visibleChange(eyes, gate, record, field, change);
    if (visible) changes.push([fieldId, visible]);
  }
  const kind = String(row['kind']) as HistoryEntry['kind'];
  if (kind === 'recordUpdated' && changes.length === 0) return null;
  const cause = JSON.parse(String(row['cause'])) as Cause;
  // Which automation, and who set it off, can be about a table this person doesn't see.
  const by = cause.userId && cause.via !== 'automation' && !cause.automation ? namedBeside(eyes.stage.db, gate, { baseId: eyes.stage.schema.id, recordId: record.id })({ id: cause.userId, name: String(row['name'] ?? '') }) : null;
  // Its name can say whom the form was sent to, so it is for those who see the links as well.
  const { permissions } = gate.table(record.tableId);
  const isTold = row['link_id'] !== null && (permissions.has('form.publishLink') || permissions.has('access.manage'));
  return {
    id, at: String(row['at']), kind, by, via: cause.via === 'clock' ? 'system' : cause.via, ...(by && cause.tokenName !== undefined ? { tokenName: cause.tokenName } : {}), changes: Object.fromEntries(changes),
    // Whoever only has an interface is a guest here, too, and the name can say whom the link was meant for.
    ...(cause.via === 'link' && row['view_link_name'] !== null && gate.knowsPeople(eyes.stage.schema.id) ? { viewLink: String(row['view_link_name']) } : {}),
    ...(isTold ? { formLink: { id: row['link_id'] as Id<'formLink'>, name: String(row['link_name']) } } : {}),
  };
}

/** null: nothing of this change is visible. A field can have had another type then, so a value that doesn't fit the type of today is left out. */
export function visibleChange(eyes: Eyes, gate: Gate, record: StoredRecord, field: Field, change: CellChange): HistoryChange | null {
  if (field.type === 'link') {
    if (!('added' in change)) return null;
    const names = (ids: Id<'record'>[]): ReadLink[] => ids.filter((id) => eyes.linked(field.options.tableId, id)).map((id) => ({ id, name: eyes.context.linkName(id) }));
    const [added, removed] = [names(change.added), names(change.removed)];
    // Also when only the order changed: that would tell someone who sees one link that there are more.
    return added.length + removed.length > 0 ? { added, removed } : null;
  }
  if ('added' in change) return null;
  if (field.type === 'lookup' && !seesAllBehind(eyes.stage.schema, gate, field)) {
    if ('tooLong' in change || !isLookupCell(change.from) || !isLookupCell(change.to)) return null;
    // Items of a chain of lookups don't say which records their values came from, and then is not now.
    const target = eyes.stage.schema.fields.get(field.options.targetFieldId);
    if (target?.type === 'lookup') return null;
    const [from, to] = [eyes.lookup(field, change.from), eyes.lookup(field, change.to)];
    return sameCell(emptyAsNull(from), emptyAsNull(to)) ? null : { from: shown(eyes, record, field, from), to: shown(eyes, record, field, to) };
  }
  if ('tooLong' in change) return { tooLong: true };
  const fits = field.type === 'lookup' ? isLookupCell : isPlainCell;
  return fits(change.from) && fits(change.to) ? { from: shown(eyes, record, field, change.from), to: shown(eyes, record, field, change.to) } : null;
}
const seesAllBehind = (schema: BaseSchema, gate: Gate, field: Field): boolean => linkRules(schema, gate, [field]).every(([, sight]) => sight?.recordFilters === null && sight.nameReadable);
const isLookupCell = (cell: StoredCell): boolean => cell === null || (Array.isArray(cell) && cell.every((item) => typeof item === 'object' && item !== null && 'recordId' in (item as LookupItem)));
/** Anything but items of a lookup. */
const isPlainCell = (cell: StoredCell): boolean => !Array.isArray(cell) || cell.every((item) => typeof item !== 'object');
const emptyAsNull = (cell: StoredCell): StoredCell => (Array.isArray(cell) && cell.length === 0 ? null : cell);
