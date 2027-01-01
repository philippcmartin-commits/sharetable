import { randomBytes } from 'node:crypto';
import { realpath } from 'node:fs';
import { open, rm, stat, statfs } from 'node:fs/promises';
import { dirname, isAbsolute, join, parse, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { AppError, phrase } from '@toastable/shared';
import type { Said } from '@toastable/shared';

/** The one of Node's own code. The other one of Windows would turn the drive letter of a network drive into the address of its server. */
export const realPath = promisify(realpath);
/** Two strokes at the start: another computer, or a way around the usual names of Windows. */
const isElsewhere = (path: string): boolean => /^[\\/]{2}/.test(path);
const isInside = (path: string, folder: string): boolean => { const way = relative(folder, path); return way === '' || (!/^\.\.([\\/]|$)/.test(way) && !isAbsolute(way)); };

/** What the disk calls the folder. A Mac takes a name in capitals for the same folder and hands it back as it was typed, so names alone don't tell. */
const identityOf = async (path: string): Promise<string | null> => stat(path, { bigint: true }).then(({ dev, ino }) => `${dev} ${ino}`, () => null);
async function withParents(path: string): Promise<Set<string | null>> {
  const found = new Set<string | null>();
  for (let at = path; ; at = dirname(at)) { found.add(await identityOf(at)); if (dirname(at) === at) return found; }
}

/** Asked again before each backup: a link in the way can lead somewhere else than on the day when the folder was chosen. */
export async function leadsInto(path: string, closed: readonly string[]): Promise<boolean> {
  const real = await realPath(path).catch(() => resolve(path));
  const above = await withParents(real);
  for (const folder of closed) {
    const identity = await identityOf(folder);
    if (isInside(real, await realPath(folder).catch(() => resolve(folder))) || (identity !== null && above.has(identity))) return true;
  }
  return false;
}

/**
 * A folder that somebody wants copies in, as an absolute path. The refusals say what is wrong with the path and nothing about what is in the folder.
 * `closed`: folders in which nothing may be, those of the data and the program.
 */
export async function checkFolder(given: string, at: number, closed: readonly string[]): Promise<{ path: string; real: string }> {
  const refuse = (message: Said): AppError => new AppError('invalidValue', message, { path: ['folders', at] });
  if (isElsewhere(given)) throw refuse(phrase('A folder on another computer needs a drive letter. Connect it as a drive first.'));
  if (!isAbsolute(given) || (process.platform === 'win32' && parse(given).root.length < 3)) throw refuse(phrase('Enter the whole path, for example E:\\Backups.'));
  const path = resolve(given);
  let real: string;
  try {
    real = await realPath(path);
    if (!(await stat(real)).isDirectory()) throw new Error('not a folder');
  } catch { throw refuse(phrase('There is no such folder on the computer that Toastable runs on.')); }
  if (isElsewhere(real)) throw refuse(phrase('A folder on another computer needs a drive letter. Connect it as a drive first.'));
  if (await leadsInto(real, closed)) throw refuse(phrase('Choose a folder outside of the folders with the data and the program of Toastable.'));
  const trial = join(path, `toastable-test-${randomBytes(8).toString('hex')}`);
  try { await (await open(trial, 'wx')).close(); await rm(trial); } catch { throw refuse(phrase('Toastable may not write into this folder.')); }
  return { path, real };
}

/** A network drive or a stick that sleeps can take long, and somebody waits for the page. */
const LONGEST_LOOK_MS = 2000;
export interface Look { freeBytes: number; /** Which disk it is. */ device: number }
/** null: it isn't there, or doesn't answer. */
export async function lookAt(folder: string): Promise<Look | null> {
  let timer: NodeJS.Timeout | undefined;
  const look = async (): Promise<Look | null> => {
    try {
      const [space, about] = await Promise.all([statfs(folder), stat(folder)]);
      return about.isDirectory() ? { freeBytes: space.bavail * space.bsize, device: about.dev } : null;
    } catch { return null; }
  };
  try { return await Promise.race([look(), new Promise<null>((done) => { timer = setTimeout(() => { done(null); }, LONGEST_LOOK_MS); })]); } finally { clearTimeout(timer); }
}
/** By the disks if both can be asked, else by their letters. */
export const isOtherDisk = (path: string, look: Look | null, data: string, dataLook: Look | null): boolean =>
  (look && dataLook ? look.device !== dataLook.device : parse(resolve(path)).root.toLowerCase() !== parse(resolve(data)).root.toLowerCase());
