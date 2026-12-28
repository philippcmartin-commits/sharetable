import type { Id } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { FileFolder } from '../files/folder.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';

/** A file without a row can belong to an export that is just being written. None takes this long. */
const STRAY_MS = 24 * 3_600_000;
interface Place { store: RecordStore; files: FileFolder }
export interface Interrupted { exportId: Id<'export'>; tableId: Id<'table'>; viewId: Id<'view'> | null; userId: Id<'user'> }

/** The hourly job: removes expired exports, and files without a row. What fails, for example because a program holds the file, is tried again next time. */
export async function removeOldExports({ store, files }: Place): Promise<{ removed: number; failed: number }> {
  const { db, nowMs } = store;
  const result = { removed: 0, failed: 0 };
  await removeRows({ store, files }, prepared(db, "SELECT id, storage_name FROM exports WHERE expires_at <= ? AND status <> 'running'").all(new Date(nowMs).toISOString()), result);
  await removeStrays({ store, files }, nowMs - STRAY_MS, result);
  return result;
}

/** Exports one person can have. Older ones go, or one person could use up the storage for everybody's exports. */
const EXPORTS_KEPT = 10;
/** Makes room for the one that is just starting. */
export async function keepNewest(place: Place, userId: Id<'user'>): Promise<void> {
  const older = prepared(place.store.db, `SELECT id, storage_name FROM exports WHERE user_id = ? AND status <> 'running' ORDER BY rowid DESC LIMIT -1 OFFSET ${EXPORTS_KEPT - 1}`).all(userId);
  await removeRows(place, older, { removed: 0, failed: 0 });
}

/** The row goes last, so that a file which can't be removed now is not forgotten. */
async function removeRows({ store: { db }, files }: Place, rows: readonly Row[], result: { removed: number; failed: number }): Promise<void> {
  for (const row of rows) {
    try {
      if (row['storage_name'] !== null) await files.remove(String(row['storage_name']));
      prepared(db, 'DELETE FROM exports WHERE id = ?').run(String(row['id']));
      result.removed += 1;
    } catch { result.failed += 1; }
  }
}

/**
 * Call once when the server starts, before the first request. Exports that were being written have failed, and what is left of their files is removed.
 * `interrupted` is called for each inside the transaction, for the audit log.
 */
export async function recoverExports({ store, files }: Place, interrupted: (one: Interrupted) => void): Promise<void> {
  inTransaction(store.db, () => {
    const rows = prepared(store.db, "UPDATE exports SET status = 'failed', problem = 'stopped' WHERE status = 'running' RETURNING id, table_id, view_id, user_id").all();
    for (const row of rows) interrupted({ exportId: row['id'] as Id<'export'>, tableId: row['table_id'] as Id<'table'>, viewId: row['view_id'] as Id<'view'> | null, userId: row['user_id'] as Id<'user'> });
  });
  // Nothing is being written yet, so every file without a row is left over.
  await removeStrays({ store, files }, Infinity, { removed: 0, failed: 0 });
}

async function removeStrays({ store, files }: Place, beforeMs: number, result: { removed: number; failed: number }): Promise<void> {
  for await (const name of files.names()) {
    if (prepared(store.db, 'SELECT 1 FROM exports WHERE storage_name = ?').get(name)) continue;
    try { if (await files.removeOld(name, beforeMs)) result.removed += 1; } catch { result.failed += 1; }
  }
}
