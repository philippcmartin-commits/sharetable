import type { ExportProblem, ExportState, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

interface NewExport { id: Id<'export'>; tableId: Id<'table'>; viewId: Id<'view'> | null; userId: Id<'user'>; filename: string; fieldIds: readonly Id<'field'>[]; rights: string; door: string }
export interface StoredExport extends ExportState { storageName: string | null; fieldIds: Id<'field'>[]; rights: string }

export function addRunning(db: Database, one: NewExport, now: string, expiresAt: string): void {
  prepared(db, `INSERT INTO exports (id, table_id, view_id, user_id, filename, status, field_ids, rights, door, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?)`).run(one.id, one.tableId, one.viewId, one.userId, one.filename, JSON.stringify(one.fieldIds), one.rights, one.door, now, expiresAt);
}
/** false: the row is gone, because the table was removed for good. */
export function setReady(db: Database, id: Id<'export'>, file: { storageName: string; size: number; records: number; expiresAt: string }): boolean {
  return prepared(db, "UPDATE exports SET status = 'ready', storage_name = ?, size = ?, record_count = ?, expires_at = ? WHERE id = ? AND status = 'running'")
    .run(file.storageName, file.size, file.records, file.expiresAt, id).changes === 1;
}
export function setFailed(db: Database, id: Id<'export'>, problem: ExportProblem): void {
  prepared(db, "UPDATE exports SET status = 'failed', problem = ? WHERE id = ? AND status = 'running'").run(problem, id);
}
/** undefined: unknown, expired, of another table, of another person or made through another door. */
export function findOwn(db: Database, place: { exportId: Id<'export'>; tableId: Id<'table'>; userId: Id<'user'>; door: string }, now: string): StoredExport | undefined {
  const row = prepared(db, 'SELECT * FROM exports WHERE id = ? AND table_id = ? AND user_id = ? AND door = ? AND expires_at > ?').get(place.exportId, place.tableId, place.userId, place.door, now);
  return row && stored(row);
}
const numberOrNull = (value: Row[string] | undefined): number | null => (value === null || value === undefined ? null : Number(value));
const stored = (row: Row): StoredExport => ({
  id: row['id'] as Id<'export'>, status: row['status'] as ExportState['status'], filename: String(row['filename']), records: numberOrNull(row['record_count']), size: numberOrNull(row['size']),
  problem: row['problem'] as ExportProblem | null, expiresAt: String(row['expires_at']),
  storageName: row['storage_name'] as string | null, fieldIds: JSON.parse(String(row['field_ids'])) as Id<'field'>[], rights: String(row['rights']),
});
