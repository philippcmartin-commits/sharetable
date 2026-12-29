import { SYNC_LIMITS, fieldsInFilter } from '@toastable/shared';
import type { Id, NamedUser, SyncLogEntry, SyncLogKind, SyncLogPage, SyncReason, SyncView } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { nameOf } from '../memory/names.ts';
import { prepared } from '../memory/statements.ts';
import { Sight } from '../records/sight.ts';
import type { RecordStore } from '../records/store.ts';
import { isReadable, seesAllRecords } from '../structure/reach.ts';
import { namesSeen, placeFor } from './places.ts';
import { lacksOf, wishOf } from './rights.ts';
import type { Holder } from './rights.ts';
import { syncsOfBase } from './rows.ts';
import type { End, Sync } from './rows.ts';
import { zonesAsked } from './zones.ts';

const named = (db: Database, gate: Gate, baseId: Id<'base'>, id: Id<'user'> | null): NamedUser | null => {
  const name = id && gate.mayName(id, baseId) ? prepared(db, 'SELECT name FROM users WHERE id = ?').get(id)?.['name'] : undefined;
  return id && name !== undefined ? { id, name: String(name) } : null;
};

type Progress = (id: Id<'sync'>) => { done: number; total: number } | null;
/** The numbers are those of all records on both sides. Whoever doesn't see them all learns only roughly how far it is: finer steps would tell the number too. */
function progressFor(gate: Gate, { source, copy }: Sync, progress: ReturnType<Progress>): SyncView['progress'] {
  if (!progress || [source, copy].every(({ tableId }) => seesAllRecords(gate, tableId))) return progress;
  const { done, total } = progress;
  return { share: total === 0 ? 0 : Math.floor((Math.min(done, total) / total) * 10) / 10 };
}
/** `baseId`: where the person asks. They manage access there. Of the other base they learn what they could see there, and no more. */
export function viewOf(store: RecordStore, holder: Holder, sync: Sync, baseId: Id<'base'>, progress: Progress): SyncView {
  const { db } = store;
  const { gate } = holder;
  const { id, source, copy, reason, conditions, keeperId, mayCreate, mayDelete, mayAddOptions } = sync;
  const sees = ({ baseId: where }: End, field: Id<'field'>): boolean => { const schema = store.memory.schema(where); return schema !== null && isReadable(gate, schema, field); };
  const fields = sync.fields.map(({ sourceId, copyId, how, goesBack, zone }) => ({ sourceFieldId: sees(source, sourceId) ? sourceId : null, fieldId: sees(copy, copyId) ? copyId : null, how, goesBack, ...(zone ? { zone } : {}) }));
  const seen = fields.filter(({ sourceFieldId, fieldId }) => sourceFieldId !== null || fieldId !== null);
  const seesConditions = conditions === null || [...fieldsInFilter(conditions)].every((field) => sees(source, field));
  return {
    id, direction: copy.baseId === baseId ? 'in' : 'out', source: placeFor(db, gate, source), copy: placeFor(db, gate, copy), state: reason === null ? 'on' : 'paused', reason,
    keeper: named(db, gate, baseId, keeperId), isMine: gate.userId === keeperId,
    fields: seen, ...(seen.length < fields.length ? { hasHiddenFields: true as const } : {}),
    conditions: seesConditions ? conditions : null, ...(seesConditions ? {} : { hasHiddenConditions: true as const }), mayCreate, mayDelete, mayAddOptions, names: namesSeen(sync, (field) => sees(copy, field)),
    zones: zonesAsked(store, holder, sync),
    progress: progressFor(gate, sync, progress(id)), missing: lacksOf(store, holder, wishOf(store, sync), true),
  };
}
export const viewsOf = (store: RecordStore, holder: Holder, baseId: Id<'base'>, progress: Progress): SyncView[] => syncsOfBase(store.db, baseId).map((sync) => viewOf(store, holder, sync, baseId, progress));

/** Newest first. Record and field are those of the side of `baseId`, and only as far as the person sees them. */
export function logOf(store: RecordStore, gate: Gate, sync: Sync, baseId: Id<'base'>, before = Number.MAX_SAFE_INTEGER): SyncLogPage {
  const { db } = store;
  const isCopy = sync.copy.baseId === baseId;
  const { tableId } = isCopy ? sync.copy : sync.source;
  const rows = prepared(db, 'SELECT * FROM sync_log WHERE sync_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?').all(sync.id, before, SYNC_LIMITS.logPage + 1);
  const look = store.lookAtBase(baseId);
  try {
    const stage = look?.stage;
    const sight = stage && new Sight(stage, gate);
    const primary = stage?.schema.tables.get(tableId)?.primaryFieldId;
    const recordOf = (id: Id<'record'> | null): SyncLogEntry['record'] => {
      const record = id ? stage?.record(tableId, id) : undefined;
      if (!record || !sight?.row(record)) return null;
      return { id: record.id, name: primary && sight.field(tableId, primary) !== 'hidden' ? nameOf(stage!, record) : null };
    };
    const fieldOf = (id: Id<'field'> | null): SyncLogEntry['field'] => {
      const field = id ? stage?.schema.fields.get(id) : undefined;
      return field && stage && isReadable(gate, stage.schema, field.id) ? { id: field.id, name: field.name } : null;
    };
    const entries = rows.slice(0, SYNC_LIMITS.logPage).map((row): SyncLogEntry => ({
      seq: Number(row['seq']), at: String(row['at']), kind: row['kind'] as SyncLogKind, by: named(db, gate, baseId, row['user_id'] as Id<'user'> | null), reason: row['reason'] as SyncReason | null,
      record: recordOf(row[isCopy ? 'record_id' : 'source_record_id'] as Id<'record'> | null), field: fieldOf(row[isCopy ? 'field_id' : 'source_field_id'] as Id<'field'> | null),
    }));
    return { entries, next: rows.length > SYNC_LIMITS.logPage ? entries.at(-1)?.seq ?? null : null };
  } finally { look?.release(); }
}
