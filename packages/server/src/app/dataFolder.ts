import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RESTORING } from '../backup/restoring/restore.ts';
import { DATABASE_FILE, FORMER_DATABASE_FILE } from '../backup/round.ts';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import { KEY_CHECK } from '../accounts/keyCheck.ts';
import { keyCheck, setKeyCheck } from '../data/accounts/keyCheck.ts';
import { moveLogInThread } from '../db/log.ts';
import { lockFile } from '../db/lock.ts';
import { openDatabase } from '../db/open.ts';
import type { Database } from '../db/open.ts';
import { keyOf } from './key/keyFile.ts';
import type { KeyOptions } from './key/keyFile.ts';
import { LOG_THREAD } from './program.ts';

export interface DataFolder {
  path: string;
  db: Database; /** Encrypts secrets of scripts, the mail password and authenticator codes. */ encryptionKey: Buffer;
  attachments: string; exports: string; snapshots: string; /** Imports and parcels that are being made. Empty after a start. */ moving: string; logs: string;
  /** For as long as the server runs, so that nobody who saves waits for it. Stop it before closing. */ moveLog(onError: (error: unknown) => void): { stop(): Promise<void> };
  close(): void;
}

/** Opens or creates the data folder. Only one process at a time: the server keeps tables in memory and must be the only one that writes. */
export function openDataFolder(path: string, options: KeyOptions = {}): DataFolder {
  const folder = resolve(path);
  mkdirSync(folder, { recursive: true });
  const lock = lockFile(join(folder, 'lock'));
  if (!lock) throw new Error(`Toastable is already running with the data folder ${folder}`);
  let db: Database | undefined;
  try {
    if (existsSync(join(folder, RESTORING))) throw new Error(`Restoring a backup into ${folder} did not come to its end. Empty the folder and restore again.`);
    const file = join(folder, DATABASE_FILE);
    takeOver(join(folder, FORMER_DATABASE_FILE), file);
    const encryptionKey = keyOf(folder, existsSync(file), options);
    const opened = db = openDatabase(file);
    needRightKey(opened, encryptionKey);
    return {
      path: folder, db: opened, encryptionKey, attachments: join(folder, 'attachments'), exports: join(folder, 'exports'), snapshots: join(folder, 'snapshots'), moving: join(folder, 'moving'), logs: join(folder, 'logs'),
      moveLog: (onError) => moveLogInThread(opened, LOG_THREAD, onError),
      close: () => { opened.close(); lock.release(); },
    };
  } catch (error) {
    db?.close();
    lock.release();
    throw error;
  }
}

/** The tables under the name that they had before. What waits beside them goes first: if this is cut off, the next start does the rest. */
function takeOver(former: string, file: string): void {
  if (existsSync(file) || !existsSync(former)) return;
  if (existsSync(`${former}-wal`)) renameSync(`${former}-wal`, `${file}-wal`);
  rmSync(`${former}-shm`, { force: true });
  renameSync(former, file);
}

/** With the wrong key nothing encrypted opens, and what is encrypted from now on would open with this one only. */
function needRightKey(db: Database, key: Buffer): void {
  const sealed = keyCheck(db);
  if (sealed === null) { setKeyCheck(db, encrypt(key, KEY_CHECK, 'right')); return; }
  try { decrypt(key, KEY_CHECK, sealed); } catch {
    throw new Error('This key does not belong to this database, so secrets and authenticator apps would not work. Nothing was encrypted with it. Use the key that was there before, or the one from the same backup as the database.');
  }
}
