import type { Cause, CellChange, Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { TextLookups } from '../cells/convert.ts';
import { cellOf, isEmptyCell } from '../cells/context.ts';
import { recast } from '../cells/recast.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { saveEvents } from '../records/events.ts';
import { writeLog } from './log.ts';
import { printOf } from './pairs.ts';
import type { Pair } from './pairs.ts';
import { syncsBeside } from './rows.ts';
import type { Sync, SyncField } from './rows.ts';
import { Values } from './values.ts';

/** Names of people and records mean something else in the other base. */
const NOTHING: TextLookups = { record: () => null, user: () => null };

interface Parts { db: Database; sync: Sync; field: SyncField; source: Reading; /** The base of the copy before the structure change. */ copy: Reading | null; from: Field; to: Field; now: string }
/**
 * What people changed in one field of the copy since both sides were equal, asked before the field gets another type. A comparison couldn't tell any more:
 * the source has other values by then, although nobody edited it.
 */
export class OpenChanges {
  readonly #parts: Parts;
  readonly #values: Values | null;
  readonly #beside: Sync | null;

  constructor(parts: Parts) {
    const { db, sync, field, source, copy, to } = parts;
    this.#parts = parts;
    const was = copy?.schema.fields.get(to.id);
    // In a field that the same change has rewritten already nobody has edited anything since.
    const isAsBefore = was !== undefined && JSON.stringify([was.type, was.options]) === JSON.stringify([to.type, to.options]);
    this.#values = copy && isAsBefore && (field.how === 'same' || field.how === 'link') ? new Values(sync, source, copy) : null;
    this.#beside = to.type === 'link' ? syncsBeside(db, sync).find((one) => one.copy.tableId === to.options.tableId) ?? null : null;
  }

  /** null: this record has none. */
  of(pair: Pair): { record: StoredRecord; cell: StoredCell } | null {
    const { sync, field, copy, from, to } = this.#parts;
    const record = this.#values && !pair.gone ? copy?.record(sync.copy.tableId, pair.copyId) : undefined;
    if (!record || !this.#values) return null;
    const text = this.#values.ofCopy(record, { field, source: from, copy: to, beside: this.#beside, isHeld: false, goesBack: field.goesBack });
    if (printOf(text) === (pair.prints[field.slot] ?? '')) return null;
    // The text of a link is another one too when a linked record is gone.
    return field.how === 'link' && !this.#isEdited(record.id, to.id) ? null : { record, cell: cellOf(record, to) };
  }
  /** The value for the field as it will be, if it can go to the source from there: only this side changed it, and nothing of it gets lost. undefined: the source wins. */
  carried(pair: Pair, { cell }: { cell: StoredCell }, next: Field): StoredCell | undefined {
    const { field, copy, to } = this.#parts;
    if (!copy || !field.goesBack || field.how !== 'same' || this.#isEdited(pair.sourceId, field.sourceId)) return undefined;
    if (isEmptyCell(cell)) return null;
    const { cell: found, problem, newOptions } = recast(to, next, cell, copy.context, NOTHING);
    return isEmptyCell(found) || problem !== undefined || newOptions !== undefined ? undefined : found;
  }
  /** Says it in the log of the sync and in the history of the record. `instead`: the field as it is from now on, with what the source has. null: links, which follow. */
  lose(pair: Pair, { record, cell }: { record: StoredRecord; cell: StoredCell }, instead: { now: Field; value: StoredCell } | null): void {
    const { db, sync, field, copy, to, now } = this.#parts;
    writeLog(db, sync.id, now, [{ kind: 'conflict', sourceId: pair.sourceId, copyId: pair.copyId, sourceFieldId: field.sourceId, fieldId: field.copyId }]);
    const revision = Number(prepared(db, 'UPDATE records SET revision = revision + 1 WHERE id = ? RETURNING revision').get(record.id)?.['revision']);
    // The history shows every value as one of today's field, so an option or a link that was lost is said by its name if that fits there.
    const was = instead && copy && !isEmptyCell(cell) ? recast(to, instead.now, cell, copy.context, NOTHING).cell : null;
    const change: CellChange = instead ? { from: was ?? cell, to: instead.value } : { added: [], removed: to.type === 'link' ? (cell ?? []) as Id<'record'>[] : [] };
    const cause: Cause = { userId: null, via: 'sync', sync: { syncId: sync.id, passes: 1 } };
    saveEvents({ db }, [{ at: now, kind: 'recordUpdated', ...sync.copy, recordId: record.id, revision, changes: { [to.id]: change }, after: null, linkNames: null, subject: null, cause }]);
  }

  /** Whether anybody but this sync edited the field of this record since the sync looked. If the history doesn't go back that far, it counts as edited. */
  #isEdited(recordId: Id<'record'>, fieldId: Id<'field'>): boolean {
    const { db, sync } = this.#parts;
    return !historyReaches(db, sync.seenSeq) || prepared(db, `SELECT 1 FROM events WHERE record_id = ?1 AND seq > ?2 AND json_type(changes, '$.' || ?3) IS NOT NULL
      AND coalesce(json_extract(cause, '$.sync.syncId'), '') <> ?4 LIMIT 1`).get(recordId, sync.seenSeq, fieldId, sync.id) !== undefined;
  }
}
/** Old events are removed from the oldest on. So none after `seq` is gone as long as one before it is there. */
function historyReaches(db: Database, seq: number): boolean {
  const first = prepared(db, 'SELECT min(seq) AS seq FROM events').get()?.['seq'];
  return typeof first === 'number' && first <= seq + 1;
}
