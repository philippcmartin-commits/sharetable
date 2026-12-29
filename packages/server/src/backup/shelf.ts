import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { timeOfCopy } from '@toastable/shared';
import type { BackupList } from '@toastable/shared';
import { readKeyFile } from './keyFile.ts';
import { readList } from './list.ts';
import { COPIES, DAMAGED, DATABASE, FILES, KEY, LEAVING, LIST, NOTE, PARTS, UNFINISHED, isCopyName, isFileName, formerPlaceOf, isRestOfCopy, placeOfInstallation, stemIn } from './names.ts';
import { drain, readPieces, sameSum, summing } from './pieces.ts';
import type { OnBytes, Sum } from './pieces.ts';

/** The place of one installation in a folder with backups. */
export interface Shelf { root: string; installation: string }
export function shelfIn(folder: string, installation: string): Shelf {
  const [root, former] = [join(folder, placeOfInstallation(installation)), join(folder, formerPlaceOf(installation))];
  return { root: !existsSync(root) && existsSync(former) ? former : root, installation };
}
export const fileOn = ({ root }: Shelf, name: string): string => join(root, FILES, stemIn(name).slice(0, 2), name);
export const copyOn = ({ root }: Shelf, name: string, part = ''): string => join(root, COPIES, name, part);

/** A real folder, not a link to one somewhere else. */
const isFolder = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
const namesIn = (path: string): string[] => (isFolder(path) ? readdirSync(path) : []);
const NOTE_TEXT = `This folder has backups of Toastable. The program makes and removes them by itself, so please change nothing in here.

To bring one back, install Toastable and run this on the new computer, with an empty folder for the data:

  node packages/server/src/app/main.ts restore --from "<the folder that this folder is in>" --data "<empty folder>"

If a password was set for the backups, you need it. Without it nobody can open them.
`;
export function makeShelf(shelf: Shelf): void {
  for (const path of [shelf.root, join(shelf.root, COPIES), join(shelf.root, FILES)]) if (!isFolder(path)) mkdirSync(path);
  const note = join(shelf.root, NOTE);
  if (!lstatSync(note, { throwIfNoEntry: false })) writeFileSync(note, NOTE_TEXT, { flag: 'wx' });
}
/** Where a new file goes, with its folder. If a link lies there instead of the folder, this throws, because it could lead anywhere. */
export function placeForFile(shelf: Shelf, name: string): string {
  const path = fileOn(shelf, name);
  if (!isFolder(dirname(path))) mkdirSync(dirname(path));
  return path;
}

/** What went bad has its ending. Files with other names are not ours. */
export interface StoredFiles { /** With their size. */ sizes: Map<string, number>; damaged: Set<string>; unfinished: string[] }
export function filesOn(shelf: Shelf): StoredFiles {
  const found: StoredFiles = { sizes: new Map(), damaged: new Set(), unfinished: [] };
  for (const part of namesIn(join(shelf.root, FILES)).filter((name) => /^[a-f0-9]{2}$/.test(name))) {
    const folder = join(shelf.root, FILES, part);
    for (const entry of namesIn(folder)) {
      const name = entry.replace(/\.(part|damaged)$/, '');
      if (!isFileName(name) || !name.startsWith(part)) continue;
      const about = lstatSync(join(folder, entry), { throwIfNoEntry: false });
      if (!about?.isFile()) continue;
      if (entry.endsWith(UNFINISHED)) found.unfinished.push(name); else if (entry.endsWith(DAMAGED)) found.damaged.add(name); else found.sizes.set(name, about.size);
    }
  }
  return found;
}

/** `set` null: not encrypted. `list` null: it can't be read, or there is no key for it. */
export interface FoundCopy { name: string; at: string; set: string | null; list: BackupList | null; /** Its database and its key are there. */ isReady: boolean }
/** Everything that it needs is there, as far as sizes show. */
export const isWhole = ({ list, isReady }: Pick<FoundCopy, 'list' | 'isReady'>, { sizes }: Pick<StoredFiles, 'sizes'>): boolean => isReady && list !== null && list.files.every((file) => sizes.get(file.name) === file.size);
/** Newest first. `keys`: of the sets that can be opened. */
export function copiesOn(shelf: Shelf, keys: ReadonlyMap<string, Buffer>): FoundCopy[] {
  return copyNames(shelf).map((name) => {
    const found = { name, at: timeOfCopy(name) ?? '' };
    let set: string | null = null;
    try {
      const keyPath = copyOn(shelf, name, KEY);
      set = existsSync(keyPath) ? readKeyFile(readFileSync(keyPath, 'utf8')).set : null;
      const setKey = set === null ? null : keys.get(set);
      if (setKey === undefined) return { ...found, set, list: null, isReady: false };
      const list = readList(copyOn(shelf, name, LIST), { copy: name, installation: shelf.installation, setKey });
      const database = lstatSync(copyOn(shelf, name, DATABASE), { throwIfNoEntry: false });
      return { ...found, set, list, isReady: (database?.isFile() ?? false) && database?.size === list.database.size && isIntact(keyPath, list.keyFile) };
    } catch { return { ...found, set, list: null, isReady: false }; }
  });
}
export const copyNames = ({ root }: Shelf): string[] => namesIn(join(root, COPIES)).filter((name) => isCopyName(name) && isFolder(join(root, COPIES, name))).sort().reverse();

/** Reads all of it. `expected` null: there should be none. */
export function isIntact(path: string, expected: Sum | null, onBytes?: OnBytes): boolean {
  if (expected === null || !existsSync(path)) return expected === null && !existsSync(path);
  try {
    const { pieces, sum } = summing(readPieces(path), onBytes);
    drain(pieces);
    return sameSum(sum(), expected);
  } catch (error) {
    if (isDisk(error)) return false;
    throw error;
  }
}
/** The disk says that it can't read or write, instead of our own code that something is wrong. */
const isDisk = (error: unknown): boolean => typeof (error as { code?: unknown } | null)?.code === 'string' && (error as { syscall?: unknown }).syscall !== undefined;

/** Its own name comes last, so what has it was finished. The folder has to be on the disk too, or a power cut could take the name back. */
export function finishCopy(shelf: Shelf, name: string): void {
  const [before, after] = [copyOn(shelf, `${name}${UNFINISHED}`), copyOn(shelf, name)];
  flushFolder(before);
  // The files themselves are flushed when they get their names, their folders here.
  flushFolder(join(shelf.root, FILES));
  patiently(() => { renameSync(before, after); });
  flushFolder(join(shelf.root, COPIES));
}
/** Only what we put there. If somebody has put something else into it, the folder stays with that. */
export function removeCopy(shelf: Shelf, name: string): void {
  let from = name;
  if (isCopyName(name)) { from = `${name}${LEAVING}`; patiently(() => { renameSync(copyOn(shelf, name), copyOn(shelf, from)); }); }
  for (const part of PARTS) for (const ending of ['', DAMAGED]) rmSync(copyOn(shelf, from, `${part}${ending}`), { force: true });
  try { rmdirSync(copyOn(shelf, from)); } catch (error) { if (!['ENOTEMPTY', 'EEXIST', 'ENOENT'].includes((error as { code?: string }).code ?? '')) throw error; }
}
/** What was left when the program or the computer stopped in the middle. */
export function removeRests(shelf: Shelf, { unfinished }: Pick<StoredFiles, 'unfinished'>): void {
  for (const name of namesIn(join(shelf.root, COPIES))) if (isRestOfCopy(name) && isFolder(copyOn(shelf, name))) removeCopy(shelf, name);
  for (const name of unfinished) rmSync(`${fileOn(shelf, name)}${UNFINISHED}`, { force: true });
}

/** Windows can't do this; there the name is safe with the file. */
export function flushFolder(path: string): void {
  if (process.platform === 'win32') return;
  const handle = openSync(path, 'r');
  try { fsyncSync(handle); } finally { closeSync(handle); }
}
/** Virus scanners hold new files for a moment, on a busy computer for seconds. Only for threads that nobody waits for. */
export function patiently(work: () => void): void {
  for (let tries = 1; ; tries += 1) {
    try { work(); return; } catch (error) {
      if (tries === 20 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as { code?: string }).code ?? '')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * tries);
    }
  }
}
