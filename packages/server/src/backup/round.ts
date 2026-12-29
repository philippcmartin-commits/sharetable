import { lstatSync, mkdirSync, readdirSync, rmSync, statfsSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { BackupProblem } from '@toastable/shared';
import { isBackupPlace } from '@toastable/shared';
import { holdFolder } from '../data/backups/hold.ts';
import { contentOfSnapshot, databaseTrouble, faultInDatabase, takeSnapshot } from '../data/backups/snapshot.ts';
import type { SnapshotContent } from '../data/backups/snapshot.ts';
import { copyInto } from './copy.ts';
import type { CopyDone, CopySet, Needed, Snapshot, Watch } from './copy.ts';
import { LOCK } from './names.ts';
import { drain, readPieces, summing } from './pieces.ts';
import type { Sum } from './pieces.ts';
import { makeShelf, shelfIn } from './shelf.ts';
import { BackupTrouble, reasonOf } from './trouble.ts';

/** What the thread gets. Everything in it can be sent to another thread, where a Buffer arrives as a Uint8Array. */
export interface RoundJob {
  /** The data folder. */ data: string; installation: string; folders: readonly { id: string; path: string }[];
  set: { id: string; setKey: Uint8Array; keyFile: string } | null; keys: ReadonlyMap<string, Uint8Array>; keep: number; nowMs: number;
}
export type FolderOutcome = { id: string; done: CopyDone & { at: string; encrypted: boolean } } | { id: string; problem: BackupProblem; /** For the log. */ error: string };
/** Called when the database has been read, so that whoever waited for its log can go on. */
interface RoundWatch extends Watch { snapshotTaken(): void }

export const DATABASE_FILE = 'toastable.db';
/** Until 0.6.0. */ export const FORMER_DATABASE_FILE = 'sharetable.db';
/** In the data folder, because the copy of the database lies open in it for a while. */
const WORK = join('backups', 'work');
/** Stays free on the disk with the data. */
const SPARE_BYTES = 200_000_000;

export function clearWork(data: string): string {
  const folder = join(data, WORK);
  rmSync(folder, { recursive: true, force: true });
  return folder;
}

/** One state of the database, copied into every folder. What goes wrong in one doesn't hold up the others. */
export async function takeRound(job: RoundJob, watch: RoundWatch): Promise<FolderOutcome[]> {
  const failed = ({ id, path }: RoundJob['folders'][number], error: unknown): FolderOutcome => ({ id, problem: reasonOf(error, path), error: error instanceof Error ? error.message : 'unknown' });
  const there = job.folders.filter(({ path }) => lstatSync(path, { throwIfNoEntry: false }) !== undefined);
  const outcomes = job.folders.filter((one) => !there.includes(one)).map((one): FolderOutcome => ({ id: one.id, problem: 'folderMissing', error: 'not there' }));
  if (there.length === 0) return outcomes;
  const work = clearWork(job.data);
  try {
    const snapshot = await prepare(job, work, watch);
    const needed = neededFiles(job.data, snapshot);
    const set: CopySet | null = job.set && { ...job.set, setKey: Buffer.from(job.set.setKey) };
    const keys = new Map([...job.keys].map(([id, key]) => [id, Buffer.from(key)]));
    for (const folder of there) {
      try {
        const done = holding(folder.path, job.installation, () => copyInto({ folder: folder.path, data: job.data, installation: job.installation, snapshot, needed, set, keys, keep: job.keep, nowMs: job.nowMs, watch }));
        outcomes.push({ id: folder.id, done: { ...done, at: snapshot.at, encrypted: set !== null } });
      } catch (error) { outcomes.push(failed(folder, error)); }
    }
  } catch (error) {
    // Before the first folder: what is wrong is here and not there.
    const trouble = databaseTrouble(error);
    const reason = error instanceof BackupTrouble ? error.reason : trouble === 'full' || (error as { code?: string } | null)?.code === 'ENOSPC' ? 'noSpaceHere' : trouble === 'damaged' ? 'databaseDamaged' : 'failed';
    outcomes.push(...there.map(({ id }): FolderOutcome => ({ id, problem: reason, error: error instanceof Error ? error.message : 'unknown' })));
  } finally {
    // It lies open in there. If a virus scanner holds it, the next round or start removes it.
    try { clearWork(job.data); } catch { /* See above. */ }
  }
  return outcomes;
}

async function prepare({ data, nowMs }: RoundJob, work: string, watch: RoundWatch): Promise<Snapshot> {
  watch.step('snapshot');
  const [from, path] = [join(data, DATABASE_FILE), join(work, DATABASE_FILE)];
  const size = [from, `${from}-wal`].reduce((all, file) => all + (lstatSync(file, { throwIfNoEntry: false })?.size ?? 0), 0);
  const { bavail, bsize } = statfsSync(data);
  if ((watch.freeBytes?.(data) ?? bavail * bsize) < size + SPARE_BYTES) throw new BackupTrouble('noSpaceHere');
  mkdirSync(work, { recursive: true, mode: 0o700 });
  await takeSnapshot(from, path, () => { watch.bytes(0); });
  watch.snapshotTaken();
  watch.step('check');
  if (faultInDatabase(path) !== null) throw new BackupTrouble('databaseDamaged');
  const { pieces, sum } = summing(readPieces(path), () => { watch.bytes(0); });
  drain(pieces);
  return { ...contentOfSnapshot(path), path, at: new Date(nowMs).toISOString(), sum: sum() };
}

/** Every file of a cell, whether the database or the folder knows it, and the packed snapshots of bases. One that came after the state of the database does no harm. */
function neededFiles(data: string, { files }: Pick<SnapshotContent, 'files'>): Needed {
  const needed = new Map<string, Sum | null>();
  for (const [name, about] of files) needed.set(posix.join('attachments', name.slice(0, 2), name), about);
  for (const place of [...placesIn(data, 'attachments'), ...placesIn(data, 'snapshots')]) if (!needed.has(place) && isBackupPlace(place)) needed.set(place, null);
  return needed;
}
function* placesIn(data: string, folder: string): Generator<string> {
  let entries;
  try { entries = readdirSync(join(data, folder), { withFileTypes: true }); } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    const place = posix.join(folder, entry.name);
    if (entry.isDirectory()) yield* placesIn(data, place); else if (entry.isFile()) yield place;
  }
}

function holding<T>(folder: string, installation: string, work: () => T): T {
  const shelf = shelfIn(folder, installation);
  makeShelf(shelf);
  const lock = holdFolder(join(shelf.root, LOCK));
  if (!lock) throw new BackupTrouble('inUse');
  try { return work(); } finally { lock.release(); }
}
