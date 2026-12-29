import { setImmediate } from 'node:timers/promises';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import type { FileFolder } from '../files/folder.ts';
import { forgetUnusedPictures } from '../looks/cleanUp.ts';
import { prepared } from '../memory/statements.ts';

const HOUR = 3_600_000;
/** How long a file waits for its record. Someone may leave a long form open and go on the next morning. */
export const WAITING_HOURS = 24;
/** A file without a row can belong to an upload that is just being saved. No upload takes this long. */
const STRAY_HOURS = 24;
/** Rows per transaction. In between, others get their turn. */
const SLICE = 200;

interface CleanUp {
  db: Database; files: FileFolder; nowMs: number;
  /** How long a file stays after it was taken out of its cell, for undo and history. The setting `trashDays`. */ keepDays: number;
}

/**
 * The hourly job. Removes files that no cell has named for `keepDays`, waiting files nobody saved, pictures that no look has, and files without a row. Those that a snapshot names stay.
 * Records in the trash and cells of fields in the trash still count. When they are removed for good, their rows go with them and the files follow here.
 * Safe at any time, also during uploads. What fails, for example because a program holds the file, is tried again next time.
 */
export async function removeUnusedFiles({ db, files, nowMs, keepDays }: CleanUp): Promise<{ removed: number; failed: number }> {
  const result = { removed: 0, failed: 0 };
  const attempt = async (remove: () => Promise<boolean>): Promise<void> => {
    try { if (await remove()) result.removed += 1; } catch { result.failed += 1; }
  };
  /** A snapshot keeps its files, although no cell has them any more. Once it is gone they have no row, and go with the strays. */
  const isKept = (name: string): boolean => prepared(db, 'SELECT 1 FROM snapshot_files WHERE storage_name = ? LIMIT 1').get(name) !== undefined;
  const gone = (name: string) => attempt(async () => { if (isKept(name)) return false; await files.remove(name); return true; });

  const time = (ago: number): string => new Date(nowMs - ago).toISOString();
  for (const row of prepared(db, 'DELETE FROM attachments WHERE record_id IS NULL AND uploaded_at < ? RETURNING storage_name').all(time(WAITING_HOURS * HOUR))) await gone(String(row['storage_name']));
  for (let after: string | null = ''; after !== null;) {
    const slice = checkSlice(db, after, time(0), time(keepDays * 24 * HOUR));
    for (const name of slice.unused) await gone(name);
    after = slice.last;
    await setImmediate();
  }

  const pictures = forgetUnusedPictures(db, { now: time(0), neverUsed: time(WAITING_HOURS * HOUR), noLongerUsed: time(keepDays * 24 * HOUR) });
  for (const name of pictures) await gone(name);

  // No rows at all, but files: more likely a database that was replaced than one where every file was removed.
  if (pictures.length === 0 && !prepared(db, 'SELECT 1 FROM attachments UNION ALL SELECT 1 FROM pictures LIMIT 1').get()) return result;
  for await (const name of files.names()) {
    if (!isKept(name) && !prepared(db, 'SELECT 1 FROM attachments WHERE storage_name = ?1 UNION ALL SELECT 1 FROM pictures WHERE storage_name = ?1').get(name)) await attempt(() => files.removeOld(name, nowMs - STRAY_HOURS * HOUR));
  }
  return result;
}

/** Looks and decides in one transaction, so a file that comes back into its cell is never removed. `last` null: that was the end. */
function checkSlice(db: Database, after: string, now: string, limit: string): { unused: string[]; last: string | null } {
  return inTransaction(db, () => {
    // The cells in the database also have those of fields in the trash.
    const rows = prepared(db, `SELECT a.id, a.storage_name, a.unused_since, EXISTS (
        SELECT 1 FROM records r, json_each(r.cells, '$.' || a.field_id) cell WHERE r.id = a.record_id AND cell.value = a.id
      ) AS used FROM attachments a WHERE a.record_id IS NOT NULL AND a.id > ? ORDER BY a.id LIMIT ?`).all(after, SLICE);
    const unused: string[] = [];
    for (const row of rows) {
      const [id, since] = [String(row['id']), row['unused_since'] as string | null];
      if (row['used'] === 1) { if (since !== null) prepared(db, 'UPDATE attachments SET unused_since = NULL WHERE id = ?').run(id); }
      else if (since === null) prepared(db, 'UPDATE attachments SET unused_since = ? WHERE id = ?').run(now, id);
      else if (since < limit) {
        prepared(db, 'DELETE FROM attachments WHERE id = ?').run(id);
        unused.push(String(row['storage_name']));
      }
    }
    return { unused, last: rows.length < SLICE ? null : String(rows.at(-1)?.['id']) };
  });
}
