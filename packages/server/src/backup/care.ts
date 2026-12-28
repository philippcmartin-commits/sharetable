import type { BackupListFile } from '@sharetable/shared';
import { lstatSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { box, unbox } from './box.ts';
import type { Watch } from './copy.ts';
import { purposeOf } from './list.ts';
import { DAMAGED, DATABASE, UNFINISHED, isItsDay } from './names.ts';
import { drain, readPieces, sameSum, writePieces } from './pieces.ts';
import { copyOn, fileOn, flushFolder, isIntact, isWhole, patiently, placeForFile, removeCopy } from './shelf.ts';
import type { FoundCopy, Shelf, StoredFiles } from './shelf.ts';

/** Every file in a folder is read again within this many days. */
const DAYS_TO_TRY_ALL = 14;
const DAY = 86_400_000;
export interface Care {
  shelf: Shelf; stored: StoredFiles; copies: FoundCopy[]; data: string; keys: ReadonlyMap<string, Buffer>; nowMs: number; watch: Watch;
  /** How many good copies stay. */ keep: number; /** Copies have a password now. */ isLocked: boolean;
}

/**
 * Reads a part of what is there already. A file that has changed since it was written is made again from the one in the data folder, to the last byte, so
 * all copies that share it are whole again. The same for one that is missing. Where that isn't possible it is set aside, and the copies that need it don't count any more.
 */
export function tryAgain({ shelf, stored, copies, data, keys, keep, isLocked, nowMs, watch }: Care): void {
  const today = Math.floor(nowMs / DAY);
  const turn = (name: string, days = DAYS_TO_TRY_ALL): boolean => isItsDay(name, today, days);
  const stop = (): void => { watch.bytes(0); };
  watch.step('older files');
  const files = new Map(copies.flatMap(({ list }) => (list?.files ?? []).map((file) => [file.name, file] as const)));
  for (const [name, file] of files) {
    const size = stored.sizes.get(name);
    if (size === file.size && (!turn(name) || isIntact(fileOn(shelf, name), file, stop))) continue;
    // With a password no file is written openly any more, whatever a list says that somebody else can have written.
    if (!(isLocked && file.set === null) && mended(shelf, file, join(data, file.place), file.set === null ? null : keys.get(file.set) ?? null)) {
      stored.sizes.set(name, file.size);
      if (stored.damaged.delete(name)) rmSync(`${fileOn(shelf, name)}${DAMAGED}`, { force: true });
    } else if (size !== undefined) {
      patiently(() => { renameSync(fileOn(shelf, name), `${fileOn(shelf, name)}${DAMAGED}`); });
      stored.sizes.delete(name);
      stored.damaged.add(name);
    }
  }
  // More often where few stay: each is read before the one that is older than it goes, so a damaged one doesn't push a good one out.
  const days = Math.max(1, Math.min(DAYS_TO_TRY_ALL, keep - 1));
  for (const copy of copies) {
    const path = copyOn(shelf, copy.name, DATABASE);
    if (!copy.list || !copy.isReady || !turn(copy.name, days) || isIntact(path, copy.list.database, stop)) continue;
    patiently(() => { renameSync(path, `${path}${DAMAGED}`); });
    copy.isReady = false;
  }
}
/** false: the original isn't there any more, or is another one. */
function mended(shelf: Shelf, file: BackupListFile, original: string, setKey: Buffer | null): boolean {
  if ((file.key === null) !== (setKey === null)) return false;
  // Something else can be in its place by now, for example a link.
  if (!lstatSync(original, { throwIfNoEntry: false })?.isFile()) return false;
  const path = placeForFile(shelf, file.name);
  try {
    const pieces = file.key !== null && setKey ? box(readPieces(original), { setKey, purpose: purposeOf('file', file.name) }, Buffer.from(file.key, 'base64url')) : readPieces(original);
    const isSame = sameSum(writePieces(`${path}${UNFINISHED}`, pieces), file) && isIntact(`${path}${UNFINISHED}`, file);
    if (!isSame) { rmSync(`${path}${UNFINISHED}`, { force: true }); return false; }
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return false;
    throw error;
  }
  patiently(() => { renameSync(`${path}${UNFINISHED}`, path); });
  flushFolder(dirname(path));
  return true;
}

/**
 * The newest good copies stay. What is older than all of them goes, and then every file that no copy names any more. As long as the list of one copy
 * can't be read, nobody knows which files it needs, so no file is removed. Answers what is left.
 */
export function keepNewest({ shelf, stored, copies, keep, nowMs, watch }: Care): FoundCopy[] {
  // One from the future is from a clock that ran ahead. It must not push out the others for years.
  const age = ({ at }: FoundCopy): number => (Date.parse(at) > nowMs + DAY ? Infinity : nowMs - Date.parse(at));
  const [newest, ...others] = copies;
  if (!newest) return [];
  const byAge = [newest, ...others.sort((a, b) => age(a) - age(b))];
  const last = byAge.filter((copy) => isWhole(copy, stored))[keep - 1];
  const left = last ? byAge.slice(0, byAge.indexOf(last) + 1) : byAge;
  for (const { name } of byAge.slice(left.length)) { watch.step('old copy'); removeCopy(shelf, name); }

  if (left.every(({ list }) => list !== null)) {
    const needed = new Set(left.flatMap(({ list }) => (list?.files ?? []).map(({ name }) => name)));
    watch.step('unused files');
    for (const name of stored.sizes.keys()) if (!needed.has(name)) rmSync(fileOn(shelf, name), { force: true });
    for (const name of stored.damaged) if (!needed.has(name)) rmSync(`${fileOn(shelf, name)}${DAMAGED}`, { force: true });
  }
  return left;
}

/** Whether what is encrypted opens too, for restoring. */
export function opens(path: string, key: string | null): boolean {
  if (key === null) return true;
  try { drain(unbox(readPieces(path), Buffer.from(key, 'base64url'))); return true; } catch { return false; }
}
