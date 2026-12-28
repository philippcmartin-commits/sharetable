import { open } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { migrations as allMigrations } from './migrations/index.ts';
import type { Migration } from './migrations/index.ts';
import { ownSteps } from './ownSteps/index.ts';
import { runOwnSteps } from './runOwnSteps.ts';
import { companionNow } from './together.ts';

export type Database = DatabaseSync;

/** `file` is a path in the data folder, or ":memory:" in tests. */
export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  try {
    // 64 MB of the database stay in memory instead of 2. One change can touch 50,000 records, and with less it takes twice as long.
    db.exec('PRAGMA cache_size = -65536');
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF;');
    migrate(db);
    runOwnSteps(db, ownSteps);
    return db;
  } catch (error) { db.close(); throw error; }
}

/**
 * A second connection that only reads. Until it is closed it shows the database as it is at this moment, however long that takes and whatever
 * others write meanwhile. Only for a database in a file.
 */
export function openReader(db: Database): Database {
  const file = db.location();
  if (!file) throw new Error('A database in memory has no second connection');
  const reader = new DatabaseSync(file, { readOnly: true });
  try {
    // The moment is that of the first reading, not of BEGIN.
    reader.exec('PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF; BEGIN; SELECT 1 FROM sqlite_schema LIMIT 1;');
    return reader;
  } catch (error) { reader.close(); throw error; }
}

export function migrate(db: Database, migrations: readonly Migration[] = allMigrations): void {
  const current = Number(db.prepare('PRAGMA user_version').get()?.['user_version'] ?? 0);
  const newest = migrations.at(-1)?.version ?? 0;
  if (current > newest) throw new Error(`The database has version ${current}, this program knows ${newest}. Install the newer program or restore a backup.`);
  // Rebuilding a table drops the old one. With foreign keys on, that would silently delete everything that refers to it.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    for (const migration of migrations) {
      if (migration.version <= current) continue;
      inTransaction(db, () => {
        db.exec(migration.sql);
        if (db.prepare('PRAGMA foreign_key_check').all().length > 0) throw new Error(`Migration ${migration.version} leaves broken references`);
        db.exec(`PRAGMA user_version = ${migration.version}`);
      });
    }
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

/** All or nothing. Calls are synchronous, so nothing else can happen in between. Not nestable: the outermost caller opens it. */
export function inTransaction<T>(db: Database, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    if (result instanceof Promise) throw new Error('A transaction cannot wait for something');
    const companion = companionNow();
    companion?.save();
    db.exec('COMMIT');
    companion?.committed();
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * For what nobody is told of yet and what the next start would take away again, such as the pieces of a base that is arriving: doesn't wait until
 * the disk has it. After a power cut the last of these can be missing, never one from the middle. The next usual transaction makes sure of them too.
 */
export function inPassingTransaction<T>(db: Database, work: () => T): T {
  db.exec('PRAGMA synchronous = NORMAL');
  try { return inTransaction(db, work); } finally { db.exec('PRAGMA synchronous = FULL'); }
}

/**
 * Brings what `inPassingTransaction` wrote to the disk without anybody waiting. Otherwise the next usual transaction does it, and after a lot of writing that takes
 * half a second. Reads nothing of the log and holds no lock on it.
 */
export async function passingToDisk(db: Database): Promise<void> {
  const file = db.location();
  if (!file) return;
  const log = await open(`${file}-wal`, 'r+');
  try { await log.sync(); } finally { await log.close(); }
}

/**
 * For secrets: whatever `work` replaces, removes or moves is overwritten in the file, and the log beside it (WAL), which still has the old pages, is emptied.
 * Slower, so not for everything. What the disk itself keeps of a file that was overwritten is out of reach.
 */
export function inTransactionWithoutTraces<T>(db: Database, work: () => T): T {
  db.exec('PRAGMA secure_delete = ON');
  let result: T;
  try { result = inTransaction(db, work); } finally { db.exec('PRAGMA secure_delete = OFF'); }
  emptyLog(db);
  return result;
}

const owed = new WeakSet<Database>();
/** While a backup reads the database, its log can't be emptied. Waiting for that would hold up everyone, so it is done when the backup says that it is through. */
function emptyLog(db: Database): void {
  try {
    db.exec('PRAGMA busy_timeout = 0');
    if (db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.['busy'] === 1) owed.add(db);
  } catch { owed.add(db); } finally { db.exec('PRAGMA busy_timeout = 5000'); }
}
/** Who stopped in the middle can have left something in the log. */
export function oweEmptyLog(db: Database): void { owed.add(db); }
/** After a backup, and now and then. */
export function emptyOwedLog(db: Database): void { if (owed.delete(db)) emptyLog(db); }
