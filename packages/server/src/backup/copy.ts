import type { BackupList, BackupListFile } from '@sharetable/shared';
import { existsSync, lstatSync, mkdirSync, renameSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SnapshotContent } from '../data/backups/snapshot.ts';
import { box, boxedSize, fileKeyIn, newFileKey, unbox } from './box.ts';
import { keepNewest, tryAgain } from './care.ts';
import type { Care } from './care.ts';
import { BackupTrouble } from './trouble.ts';
import { listPieces, purposeOf, readList } from './list.ts';
import { DATABASE, KEY, LIST, UNFINISHED, newCopyName, newFileName, stemIn, stemOf } from './names.ts';
import { drain, readPieces, sameSum, summing, writePieces } from './pieces.ts';
import type { Sum } from './pieces.ts';
import { copiesOn, copyOn, fileOn, filesOn, finishCopy, flushFolder, isIntact, isWhole, makeShelf, patiently, placeForFile, removeCopy, removeRests, shelfIn } from './shelf.ts';
import type { Shelf, StoredFiles } from './shelf.ts';

/** A finished state of the database that has passed its check. Every folder gets the same. */
export interface Snapshot extends SnapshotContent { path: string; at: string; sum: Sum }
/** Files that have to come along: where they are in the data folder, and what the database says about them. */
export type Needed = ReadonlyMap<string, Sum | null>;
export interface CopySet { id: string; setKey: Buffer; keyFile: string }
interface CopyJob {
  folder: string; data: string; installation: string; snapshot: Snapshot; needed: Needed;
  /** null: without a password. */ set: CopySet | null; /** Of all sets, to read older copies. */ keys: ReadonlyMap<string, Buffer>;
  keep: number; nowMs: number; watch: Watch;
}
/** Both can throw, which ends the work in good order. `step` stands before each part of the work, so that tests can stop there. */
export interface Watch { step(name: string): void; bytes(count: number): void; /** How much there will be. */ expect(count: number): void; freeBytes?(path: string): number }
export interface CopyDone { name: string; bytes: number; copies: number; damagedCopies: number; openCopies: number; filesMissing: number; /** Of the copies that are there and of their files, which can be older. */ sets: string[] }

/** Stays free on the disk with the copies. */
const SPARE_BYTES = 50_000_000;
const freeOn = (path: string): number => { const { bavail, bsize } = statfsSync(path); return bavail * bsize; };

/**
 * One copy into one folder. Everything is written under another name, read back and compared, and only then the copy gets its own name. Copies from before are only
 * touched after that. Call `holdFolder` first: two at once would remove each other's files.
 */
export function copyInto(job: CopyJob): CopyDone {
  const { folder, installation, snapshot, set, keys, watch, needed } = job;
  const shelf = shelfIn(folder, installation);
  makeShelf(shelf);
  watch.step('rests');
  const stored = filesOn(shelf);
  removeRests(shelf, stored);
  const older = copiesOn(shelf, keys);
  const care: Care = { shelf, stored, copies: older, data: job.data, keys, keep: job.keep, isLocked: set !== null, nowMs: job.nowMs, watch };
  tryAgain(care);

  const plan = planFiles(job, stored, older.flatMap(({ list }) => (list ? [list] : [])));
  watch.expect(2 * (snapshot.sum.size + plan.newBytes));
  if ((watch.freeBytes ?? freeOn)(shelf.root) < snapshot.sum.size + plan.newBytes + SPARE_BYTES) throw new BackupTrouble('noSpace');
  watch.step('files');
  let missing = 0;
  const files = [...needed].flatMap(([place, about]) => {
    const file = plan.known.get(place) ?? addFile(job, shelf, stored, place, about);
    // One that the database doesn't name was removed a moment ago.
    if (!file && about) missing += 1;
    return file ?? [];
  });

  const name = newCopyName(snapshot.at);
  const part = `${name}${UNFINISHED}`;
  mkdirSync(copyOn(shelf, part));
  try {
    const list = writeCopy(job, shelf, part, { name, files, missing });
    watch.step('name');
    finishCopy(shelf, name);
    watch.step('old copies');
    care.copies = [{ name, at: snapshot.at, set: set?.id ?? null, list, isReady: true }, ...older];
    const left = keepNewest(care);
    const good = left.filter((copy) => isWhole(copy, stored));
    return {
      name, bytes: list.database.size + list.files.reduce((all, { size }) => all + size, 0), copies: good.length, damagedCopies: left.length - good.length, openCopies: good.filter((copy) => copy.set === null).length,
      filesMissing: list.missing + list.files.filter(({ odd }) => odd).length, sets: [...new Set(left.flatMap((copy) => [copy.set, ...(copy.list?.files ?? []).map((file) => file.set)]))].filter((id) => id !== null),
    };
  } catch (error) {
    // Whatever can't be removed now is removed by the next round.
    if (existsSync(copyOn(shelf, part))) try { removeCopy(shelf, part); } catch { /* See above. */ }
    throw error;
  }
}

/** Which files are there already and what is still to be written. A file that lies open is never taken for an encrypted copy, nor the other way round. */
function planFiles({ needed, set, data }: CopyJob, stored: StoredFiles, lists: readonly BackupList[]): { known: Map<string, BackupListFile>; newBytes: number } {
  const known = new Map<string, BackupListFile>();
  for (const { files } of lists) {
    for (const file of files) if (needed.has(file.place) && !known.has(file.place) && (file.key === null) === (set === null) && stored.sizes.get(file.name) === file.size) known.set(file.place, file);
  }
  let newBytes = 0;
  for (const place of needed.keys()) if (!known.has(place)) newBytes += boxedSize(lstatSync(join(data, place), { throwIfNoEntry: false })?.size ?? 0);
  return { known, newBytes };
}

/** null: it is gone from the data folder. */
function addFile({ data, set, watch }: CopyJob, shelf: Shelf, stored: StoredFiles, place: string, about: Sum | null): BackupListFile | null {
  const from = join(data, place);
  if (!lstatSync(from, { throwIfNoEntry: false })?.isFile()) return null;
  const rest = about && leftBefore(shelf, stored, place, about, set);
  if (rest) return rest;
  const name = newFileName(place, set !== null);
  const path = placeForFile(shelf, name);
  watch.step('file');
  const key = set && newFileKey();
  const original = summing(readPieces(from), (count) => { watch.bytes(count); });
  let sum: Sum;
  try { sum = writePieces(`${path}${UNFINISHED}`, set && key ? box(original.pieces, { setKey: set.setKey, purpose: purposeOf('file', name) }, key) : original.pieces); } catch (error) {
    if (!lstatSync(from, { throwIfNoEntry: false })) return null;
    throw error;
  }
  needSame(`${path}${UNFINISHED}`, sum, watch);
  patiently(() => { renameSync(`${path}${UNFINISHED}`, path); });
  flushFolder(dirname(path));
  stored.sizes.set(name, sum.size);
  return { place, name, ...sum, key: key?.toString('base64url') ?? null, set: set?.id ?? null, ...(about && !sameSum(about, original.sum()) ? { odd: true } : {}) };
}
/** A file from a round that was stopped before its copy was finished. Without this, a first copy that takes hours would begin anew after every restart. */
function leftBefore(shelf: Shelf, { sizes }: StoredFiles, place: string, about: Sum, set: CopySet | null): BackupListFile | null {
  const [stem, size] = [stemOf(place), set ? boxedSize(about.size) : about.size];
  for (const [name, found] of sizes) {
    if (stemIn(name) !== stem || found !== size || name.endsWith('.box') !== (set !== null)) continue;
    try {
      const path = fileOn(shelf, name);
      const key = set && fileKeyIn(path, { setKey: set.setKey, purpose: purposeOf('file', name) });
      const outside = summing(readPieces(path));
      const inside = summing(key ? unbox(outside.pieces, key) : outside.pieces);
      drain(inside.pieces);
      if (sameSum(inside.sum(), about)) return { place, name, ...outside.sum(), key: key?.toString('base64url') ?? null, set: set?.id ?? null };
    } catch { /* Of another set, or half a file. Nothing names it, so it goes with the old ones. */ }
  }
  return null;
}

function writeCopy({ installation, snapshot, set, watch }: CopyJob, shelf: Shelf, part: string, { name, files, missing }: Pick<BackupList, 'files' | 'missing'> & { name: string }): BackupList {
  watch.step('database');
  const key = set && newFileKey();
  const from = readPieces(snapshot.path);
  const path = copyOn(shelf, part, DATABASE);
  const database = writePieces(path, set && key ? box(from, { setKey: set.setKey, purpose: purposeOf(DATABASE, name) }, key) : from, (count) => { watch.bytes(count); });
  // The state that was opened and has passed its check, to the last byte.
  const inside = summing(key ? unbox(readPieces(path), key) : readPieces(path), (count) => { watch.bytes(count); });
  try { drain(inside.pieces); } catch { throw new BackupTrouble('notReadBack'); }
  if (!sameSum(inside.sum(), snapshot.sum)) throw new BackupTrouble('notReadBack');

  watch.step('key');
  if (set) writePieces(copyOn(shelf, part, KEY), [Buffer.from(set.keyFile)]);
  const keyFile = set && summing([Buffer.from(set.keyFile)]);
  if (keyFile) drain(keyFile.pieces);
  watch.step('list');
  const list: BackupList = {
    format: 1, installation, copy: name, at: snapshot.at, version: snapshot.version, database: { ...database, key: key?.toString('base64url') ?? null }, keyFile: keyFile?.sum() ?? null, files, missing,
  };
  writePieces(copyOn(shelf, part, LIST), listPieces(list, set?.setKey ?? null));
  watch.step('try');
  if (list.keyFile && !isIntact(copyOn(shelf, part, KEY), list.keyFile)) throw new BackupTrouble('notReadBack');
  let again: BackupList;
  try { again = readList(copyOn(shelf, part, LIST), { copy: name, installation, setKey: set?.setKey ?? null }); } catch { throw new BackupTrouble('notReadBack'); }
  if (JSON.stringify(again.files) !== JSON.stringify(files) || !files.every((file) => lstatSync(fileOn(shelf, file.name), { throwIfNoEntry: false })?.size === file.size)) throw new BackupTrouble('notReadBack');
  return again;
}
function needSame(path: string, sum: Sum, watch: Watch): void { if (!isIntact(path, sum, (count) => { watch.bytes(count); })) throw new BackupTrouble('notReadBack'); }
