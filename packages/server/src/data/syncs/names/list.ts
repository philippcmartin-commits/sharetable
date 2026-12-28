import type { Cause, Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { inTransaction } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import type { Reading } from '../../memory/stage.ts';
import type { RecordStore } from '../../records/store.ts';
import { newestEvent, writeNamesSeen } from '../rows.ts';
import type { Sync } from '../rows.ts';
import { nameKey } from './nameKey.ts';

type RecordId = Id<'record'>;
type SyncId = Id<'sync'>;
export const tablesOf = ({ names }: Pick<Sync, 'names'>): Id<'table'>[] => [...new Set(names.map(({ tableId }) => tableId))];

export const knownName = (db: Database, syncId: SyncId, id: RecordId): string | null =>
  (prepared(db, 'SELECT name FROM sync_names_records WHERE sync_id = ? AND record_id = ?').get(syncId, id)?.['name'] ?? null) as string | null;
/** Whether at least `many` records have this name. */
export const isShared = (db: Database, syncId: SyncId, tableId: Id<'table'>, name: string, many: number): boolean =>
  prepared(db, 'SELECT 1 FROM sync_names_records WHERE sync_id = ? AND table_id = ? AND name = ? LIMIT 1 OFFSET ?').get(syncId, tableId, name, many - 1) !== undefined;
/** `name` empty: it has none, or it is gone. */
export function keepName(db: Database, syncId: SyncId, tableId: Id<'table'>, id: RecordId, name: string): void {
  if (name === '') prepared(db, 'DELETE FROM sync_names_records WHERE sync_id = ? AND record_id = ?').run(syncId, id);
  else prepared(db, 'INSERT INTO sync_names_records (sync_id, record_id, table_id, name) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (sync_id, record_id) DO UPDATE SET table_id = ?3, name = ?4').run(syncId, id, tableId, name);
}
/** What is written down can be a moment behind, so each one is looked at. More than two are never needed: a name that several have is linked to none. */
export function recordsNamed(stage: Reading, syncId: SyncId, tableId: Id<'table'>, name: string): RecordId[] {
  const found: RecordId[] = [];
  for (const row of prepared(stage.db, 'SELECT record_id FROM sync_names_records WHERE sync_id = ? AND table_id = ? AND name = ?').iterate(syncId, tableId, name)) {
    const record = stage.record(tableId, row['record_id'] as RecordId);
    if (record && nameKey(stage, record) === name) found.push(record.id);
    if (found.length === 2) break;
  }
  return found;
}
/** Later, some at a time, the records of the copy that have this name, or that belong to this record, look for it again. */
export function askNames(db: Database, syncId: SyncId, tableId: Id<'table'>, asked: { names: Iterable<string>; targets?: Iterable<RecordId> }, cause: Cause): void {
  const add = (name: string | null, target: RecordId | null): void => {
    prepared(db, 'INSERT INTO sync_names_again (sync_id, table_id, name, target_id, cause) VALUES (?, ?, ?, ?, ?)').run(syncId, tableId, name, target, JSON.stringify(cause));
  };
  for (const name of asked.names) if (name !== '') add(name, null);
  for (const target of asked.targets ?? []) add(null, target);
}

/** How far the list is. `tables`: still to be read, the first one from the record with the number `after` on. null: what was there before has to go first. */
export interface Listing { tables: readonly Id<'table'>[] | null; after: number }
/** Makes the list anew, a piece at a time, before all records are compared. null: it is complete. Changes from now on are read from the history once it is. */
export function beginList(db: Database, sync: Sync): Listing | null {
  inTransaction(db, () => { writeNamesSeen(db, sync.id, newestEvent(db)); prepared(db, 'DELETE FROM sync_names_again WHERE sync_id = ?').run(sync.id); });
  return sync.names.length === 0 ? null : { tables: null, after: 0 };
}
export function listMore(store: RecordStore, sync: Sync, { tables, after }: Listing, most: number): Listing | null {
  const { db } = store;
  if (tables === null) {
    const { changes } = inTransaction(db, () => prepared(db, 'DELETE FROM sync_names_records WHERE sync_id = ?1 AND record_id IN (SELECT record_id FROM sync_names_records WHERE sync_id = ?1 LIMIT ?2)').run(sync.id, most));
    return { tables: Number(changes) < most ? tablesOf(sync) : null, after: 0 };
  }
  const [tableId, ...others] = tables;
  const look = tableId && store.lookAtBase(sync.copy.baseId);
  if (!look) return null;
  try {
    const { stage } = look;
    const rows = stage.schema.tables.has(tableId) ? prepared(db, 'SELECT id, number FROM records WHERE table_id = ? AND deleted_at IS NULL AND number > ? ORDER BY number LIMIT ?').all(tableId, after, most) : [];
    inTransaction(db, () => { for (const row of rows) { const record = stage.record(tableId, row['id'] as RecordId); if (record) keepName(db, sync.id, tableId, record.id, nameKey(stage, record)); } });
    if (rows.length === most) return { tables, after: Number(rows.at(-1)!['number']) };
    return others.length > 0 ? { tables: others, after: 0 } : null;
  } finally { look.release(); }
}
