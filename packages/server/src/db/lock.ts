import { DatabaseSync } from 'node:sqlite';

/**
 * Holds a lock on a file until `release` or the end of the process, also after a crash. null: another process has it.
 * SQLite does it, because Node has no locks for files.
 */
export function lockFile(file: string): { release(): void } | null {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE');
  } catch (error) {
    db.close();
    if ((error as { errcode?: number }).errcode === 5) return null;
    throw error;
  }
  return { release: () => { db.close(); } };
}
