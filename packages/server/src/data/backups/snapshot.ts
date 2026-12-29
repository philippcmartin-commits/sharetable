import { DatabaseSync, backup } from 'node:sqlite';
import { migrations } from '../../db/migrations/index.ts';
import { emptyOwedLog } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';

/** 4 MB. Between two steps others can write, and the copy can be stopped. */
const PAGES_PER_STEP = 1000;
/** In Node 26 the promise of `backup` is settled without waking up whoever waits for it, so in a thread with nothing else to do it can take for ever. Any timer wakes it. */
const WAKE_MS = 10;

/**
 * One consistent state of a database that is in use, as a plain file. It has a connection of its own and reads the state of one moment, so nobody who writes
 * waits for it, and what they write meanwhile doesn't make it start anew. `onStep` can throw, which ends it.
 */
export async function takeSnapshot(from: string, to: string, onStep: (part: number) => void): Promise<void> {
  const db = new DatabaseSync(from);
  const waking = setInterval(() => {}, WAKE_MS);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL; BEGIN');
    // The state is fixed with the first read, not with BEGIN.
    db.prepare('SELECT count(*) FROM sqlite_schema').get();
    await backup(db, to, { rate: PAGES_PER_STEP, progress: ({ totalPages, remainingPages }) => { onStep(totalPages === 0 ? 1 : 1 - remainingPages / totalPages); } });
    db.exec('COMMIT');
    // What was written meanwhile lies in the log beside the database. Moving it here spares the server a long moment. It holds up nobody.
    db.exec('PRAGMA wal_checkpoint(PASSIVE)');
  } finally { clearInterval(waking); db.close(); }
}

/** For the server, once the snapshot is over: empties the log if somebody replaced a secret meanwhile. */
export function afterSnapshot(db: Database): void { emptyOwedLog(db); }

/** null: everything is fine. Makes it a single file without a log beside it. Slow with a large database, and nothing can interrupt it: not for the thread that answers people. */
export function faultInDatabase(file: string): string | null {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA journal_mode = DELETE');
    const answer = String(db.prepare('PRAGMA integrity_check(1)').get()?.['integrity_check']);
    if (answer !== 'ok') return answer;
    return db.prepare('PRAGMA foreign_key_check').get() ? 'broken references' : null;
  } catch (error) {
    // Without the content of anything: these are messages of SQLite about its own file.
    return error instanceof Error ? error.message : 'unreadable';
  } finally { db?.close(); }
}

interface FileInDatabase { size: number; sha256: string }
export interface SnapshotContent { version: number; /** By the name under which they are stored. */ files: Map<string, FileInDatabase> }
export function contentOfSnapshot(file: string): SnapshotContent {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const files = new Map<string, FileInDatabase>();
    // A copy that an older version made has no pictures yet.
    const hasPictures = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'pictures'").get() !== undefined;
    // no text
    const stored = `SELECT storage_name, size, sha256 FROM attachments${hasPictures ? ' UNION ALL SELECT storage_name, size, sha256 FROM pictures' : ''}`;
    for (const row of db.prepare(stored).iterate()) files.set(String(row['storage_name']), { size: Number(row['size']), sha256: String(row['sha256']) });
    return { version: Number(db.prepare('PRAGMA user_version').get()?.['user_version']), files };
  } finally { db.close(); }
}
/** Of the newest database that this program can open. */
export const newestVersion = (): number => migrations.at(-1)?.version ?? 0;

/** What SQLite itself says, by its numbers. */
export function databaseTrouble(error: unknown): 'full' | 'damaged' | null {
  const code = (error as { errcode?: unknown } | null)?.errcode;
  return code === 13 ? 'full' : code === 11 || code === 26 ? 'damaged' : null;
}
