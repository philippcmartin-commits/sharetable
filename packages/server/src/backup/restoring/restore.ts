import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { BackupListFile } from '@sharetable/shared';
import { decrypt } from '../../accounts/encryption.ts';
import { KEY_CHECK } from '../../accounts/keyCheck.ts';
import { faultInDatabase } from '../../data/backups/snapshot.ts';
import { settleRestored } from '../../data/backups/restored.ts';
import type { Settled } from '../../data/backups/restored.ts';
import { unbox } from '../box.ts';
import { DATABASE } from '../names.ts';
import { readPieces, sameSum, summing, writePieces } from '../pieces.ts';
import type { OnBytes, Sum } from '../pieces.ts';
import { DATABASE_FILE } from '../round.ts';
import { copyOn, fileOn, flushFolder, patiently } from '../shelf.ts';
import { RestoreProblem } from './source.ts';
import type { OpenCopy } from './source.ts';

/** In the data folder until everything is there. The server doesn't start with it. */
export const RESTORING = 'restoring';

/** How the key gets to this computer. Comes from `packages/server/src/app/key`. */
interface KeyPlace { /** `fromCopy` null: it isn't in there. Throws if this computer can't use it. */ choose(fromCopy: Buffer | null): Buffer; store(folder: string, key: Buffer): void }
interface Restoring { copy: OpenCopy; /** Damaged ones, which are left out. */ without: readonly BackupListFile[]; data: string; key: KeyPlace; nowMs: number; onBytes: OnBytes }
export type Restored = Settled & { /** Files that came back. */ files: number; /** Packed snapshots of bases, which only open with the key. */ snapshotsLeft: number };

/** Must be empty or not there, and away from the copies. Looks only. `shelf`: what belongs to the installation in the chosen folder. Beside that the data may lie. */
export function needEmpty(data: string, shelf: string | null): void {
  const folder = resolve(data);
  const found = lstatSync(folder, { throwIfNoEntry: false });
  if (found && !found.isDirectory()) throw new RestoreProblem(`${folder} is not a folder.`);
  if (found && readdirSync(folder).length > 0) throw new RestoreProblem(`${folder} is not empty. A backup is only restored into an empty folder, so that nothing is ever written over.`);
  if (shelf === null) return;
  const way = relative(resolve(shelf), folder);
  if (way === '' || (!way.startsWith('..') && !isAbsolute(way))) throw new RestoreProblem('Choose a folder for the data outside of the folder with the backups.');
}

/** Call `checkCopy` before. After an error the folder is as empty as before, and after a power cut the server refuses to start with it. */
export function restoreInto({ copy, without, data, key, nowMs, onBytes }: Restoring): Restored {
  const { shelf, name, list, installationKey } = copy;
  needEmpty(data, shelf.root);
  // Before anything is written: it can refuse.
  const ownKey = key.choose(installationKey);
  const folder = resolve(data);
  const isNew = !existsSync(folder);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(join(folder, RESTORING), '', { flag: 'wx' });
    const database = join(folder, `${DATABASE_FILE}.part`);
    bringBack(copyOn(shelf, name, DATABASE), list.database, database, onBytes);
    if (faultInDatabase(database) !== null) throw new RestoreProblem('The database of this copy has a fault. Choose another copy.');
    const settled = settleRestored(database, {
      copyFrom: list.at, at: new Date(nowMs).toISOString(),
      opensSealed: (sealed) => { try { decrypt(ownKey, KEY_CHECK, sealed); return true; } catch { return false; } },
    });
    const left = new Set(without.map(({ place }) => place));
    const isSnapshot = ({ place }: BackupListFile): boolean => place.startsWith('snapshots/');
    const files = list.files.filter((file) => !left.has(file.place) && !(settled.lost && isSnapshot(file)));
    for (const file of files) {
      // The list was checked: a place is a plain path in one of two folders, and each comes once.
      const path = join(folder, file.place);
      mkdirSync(dirname(path), { recursive: true });
      bringBack(fileOn(shelf, file.name), file, path, onBytes);
    }
    for (const path of new Set(files.flatMap(({ place }) => { const inside = dirname(place); return [inside, dirname(inside)]; }))) flushFolder(join(folder, path));
    key.store(folder, ownKey);
    patiently(() => { renameSync(database, join(folder, DATABASE_FILE)); });
    flushFolder(folder);
    patiently(() => { rmSync(join(folder, RESTORING)); });
    return { ...settled, files: files.length, snapshotsLeft: settled.lost ? list.files.filter(isSnapshot).length : 0 };
  } catch (error) {
    // All of it is from here: the folder was empty a moment ago.
    for (const entry of readdirSync(folder)) rmSync(join(folder, entry), { recursive: true, force: true });
    if (isNew) rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}
/** Compared once more: a bad stick can read well once and badly the next time. */
function bringBack(from: string, { key, ...expected }: Sum & { key: string | null }, to: string, onBytes: OnBytes): void {
  const stored = summing(readPieces(from), onBytes);
  try { writePieces(to, key === null ? stored.pieces : unbox(stored.pieces, Buffer.from(key, 'base64url'))); } catch (error) {
    if ((error as { code?: string }).code === 'ENOSPC') throw new RestoreProblem('There is not enough space on the disk for the data.');
    throw error;
  }
  if (!sameSum(stored.sum(), expected)) throw new RestoreProblem('The copy could not be read the same way twice. The disk it is on may be failing. Copy it to another one, or choose another copy.');
}
