import { AppError } from '@sharetable/shared';
import type { CellChange, Id, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { updateFrom } from '../records/write.ts';
import type { Written } from '../records/write.ts';
import { Eyes } from './eyes.ts';
import { KINDS, visibleChange } from './history.ts';
import { readableFields } from './fieldNames.ts';
import { readableTable } from './plan.ts';
import { visibleRow } from './read.ts';
import { openPlace } from './sealedPlace.ts';

interface Restoring { tableId: Id<'table'>; recordId: Id<'record'>; entry: string; fieldId: Id<'field'>; side: 'before' | 'after'; ifRevision?: number | undefined }

/**
 * Writes one value of a history entry into the record again. Only what the history shows this person can be brought back, and it goes the way of
 * every change: the right to write, today's type of the field, options and people that still exist. So it is also an entry of its own.
 */
export function restoreValue(store: RecordStore, gate: Gate, { tableId, recordId, entry, fieldId, side, ifRevision }: Restoring): Written {
  const seq = openPlace(recordId, entry, 'entry');
  try {
    return updateFrom(store, gate, tableId, (stage) => {
      const eyes = new Eyes(stage, gate);
      const { table, access } = readableTable(stage, gate, tableId);
      const record = visibleRow(eyes, tableId, recordId);
      const field = readableFields(table, access).find((one) => one.id === fieldId);
      const change = field && changeAt(stage, recordId, seq, fieldId);
      if (!field || !change || !visibleChange(eyes, gate, record, field, change)) throw new AppError('notFound', 'This entry has no value for this field', { path: ['fieldId'] });
      if ('tooLong' in change) throw new AppError('invalidValue', 'The value was too long to be kept', { path: ['fieldId'] });
      const value = field.type === 'link' ? linksThen(stage, eyes, record, field, { seq, side }) : 'from' in change ? (side === 'before' ? change.from : change.to) : null;
      return { tableId, records: [{ id: recordId, fields: { [fieldId]: value }, ifRevision }] };
    });
  } catch (error) {
    // The place in the request that `updateRecords` would have.
    if (error instanceof AppError && error.path?.[0] === 'records') throw new AppError(error.code, error.said, { path: ['fieldId'] });
    throw error;
  }
}

function changeAt(stage: Stage, recordId: Id<'record'>, seq: number, fieldId: Id<'field'>): CellChange | null {
  const row = prepared(stage.db, `SELECT json_extract(changes, '$.' || ?) AS change FROM events WHERE seq = ? AND record_id = ? AND kind IN (${KINDS})`).get(fieldId, seq, recordId);
  return row && row['change'] !== null ? JSON.parse(String(row['change'])) as CellChange : null;
}

/** The history of a link has only what came and went. So the list of that time is found by going back from today. Records that are gone, or out of sight, are left out. */
function linksThen(stage: Stage, eyes: Eyes, record: StoredRecord, field: LinkField, { seq, side }: { seq: number; side: 'before' | 'after' }): Id<'record'>[] {
  const ids = new Set((record.cells[field.id] ?? []) as Id<'record'>[]);
  const later = prepared(stage.db, `SELECT seq, json_extract(changes, '$.' || ?1) AS change FROM events
    WHERE record_id = ?2 AND seq >= ?3 AND kind IN (${KINDS}) AND json_type(changes, '$.' || ?1) IS NOT NULL ORDER BY seq DESC`).all(field.id, record.id, seq);
  for (const row of later) {
    if (side === 'after' && Number(row['seq']) === seq) break;
    const change = JSON.parse(String(row['change'])) as CellChange;
    if (!('added' in change)) throw new AppError('invalidValue', 'The field had another type in between', { path: ['fieldId'] });
    for (const id of change.added) ids.delete(id);
    for (const id of change.removed) ids.add(id);
  }
  return [...ids].filter((id) => eyes.linked(field.options.tableId, id));
}
