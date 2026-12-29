import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lockFile } from '../../server/src/db/lock.ts';
import { Refusal } from './refusal.ts';
import { COMPLETE, COPIES, DATABASE, FORMER, WAITING } from './tables.ts';

/** What an update may change. Files that people uploaded never change, so they stay where they are. */
const PARTS = [DATABASE, WAITING, FORMER, `${FORMER}-wal`, 'encryption.key'];
const KEPT = 2;
/** Named after the version from before. The others are of a repair or an installation, and stay until somebody deletes them. */
const isOfUpdate = (name: string): boolean => /^\d/.test(name);

/** The data folder belongs to us as long as `work` runs. */
function alone<T>(data: string, work: () => T): T {
  const lock = lockFile(join(data, 'lock'));
  if (!lock) throw new Error(`Another program is using the data folder ${data}`);
  try { return work(); } finally { lock.release(); }
}

/** Before a new installation goes on with tables that are there. Nobody knows how often that is tried, so no older copy goes for it. */
export const copyBeforeInstall = (data: string): string => copyBeforeUpdate(data, 'found', new Date());
/** The same before a repair. */
export const copyBeforeRepair = (data: string): string => join(data, COPIES, copyBeforeUpdate(data, 'repair', new Date()));
/** Copies the database of a stopped server, beside it. Returns the name of the copy. */
export function copyBeforeUpdate(data: string, from: string, now = new Date(), kept = KEPT): string {
  return alone(data, () => {
    const parts = PARTS.filter((name) => existsSync(join(data, name)));
    const bytes = parts.reduce((sum, name) => sum + statSync(join(data, name)).size, 0);
    const { bavail, bsize } = statfsSync(data);
    // Twice: the new version may write the whole database again.
    if (bavail * bsize < bytes * 2 + 200_000_000) throw tooFull(bytes);
    const name = `${from}-${now.toISOString().replace(/[:.]/g, '-')}`;
    const folder = join(data, COPIES, name);
    mkdirSync(folder, { recursive: true });
    try {
      for (const part of parts) copySafely(join(data, part), join(folder, part));
      writeFileSync(join(folder, COMPLETE), '', { flush: true });
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOSPC') throw error;
      // Half a copy is of no use, and takes the space that is missing.
      rmSync(folder, { recursive: true, force: true });
      throw tooFull(bytes);
    }
    const old = readdirSync(join(data, COPIES)).filter((one) => one !== name && isOfUpdate(one)).sort((a, b) => statSync(join(data, COPIES, b)).mtimeMs - statSync(join(data, COPIES, a)).mtimeMs).slice(kept - 1);
    for (const one of old) rmSync(join(data, COPIES, one), { recursive: true, force: true });
    return name;
  });
}

const tooFull = (bytes: number): Refusal => new Refusal('fullForCopy', `There is too little free space for a copy of the tables, which have ${Math.ceil(bytes / 1_000_000)} MB. Nothing was changed.`);

/** Puts the copy in place of what the new version made. Can be cut off anywhere and done again. */
export function putBack(data: string, name: string): void {
  alone(data, () => {
    const folder = join(data, COPIES, name);
    if (!existsSync(join(folder, COMPLETE))) throw new Error(`The copy ${folder} isn't complete, so it wasn't used`);
    const arriving = PARTS.filter((part) => existsSync(join(folder, part)));
    for (const part of arriving) copySafely(join(folder, part), join(data, `${part}.back`));
    // What waits beside a database belongs to that database only. With another one it would damage it.
    for (const rest of [WAITING, `${DATABASE}-shm`, `${FORMER}-wal`, `${FORMER}-shm`]) rmSync(join(data, rest), { force: true });
    const waits = (part: string): boolean => part.endsWith('-wal');
    for (const part of arriving.filter((one) => !waits(one))) renameSync(join(data, `${part}.back`), join(data, part));
    // The new version has given the tables another name. The older one goes on with its own, and only one of the two may stay.
    if (arriving.includes(FORMER)) rmSync(join(data, DATABASE), { force: true });
    for (const part of arriving.filter(waits)) renameSync(join(data, `${part}.back`), join(data, part));
  });
}

function copySafely(from: string, to: string): void {
  copyFileSync(from, to);
  const file = openSync(to, 'r+');
  try { fsyncSync(file); } finally { closeSync(file); }
  if (statSync(to).size !== statSync(from).size) throw new Error(`${to} is not complete`);
}
