import { mkdirSync } from 'node:fs';
import { opendir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, parse, resolve } from 'node:path';
import { AppError, phrase } from '@toastable/shared';
import type { FolderList, FolderPlace } from '@toastable/shared';
import { lookAt, realPath } from './places.ts';
import type { Look } from './places.ts';

/** Nobody reads a longer list, and whoever wants another folder can still type its path. */
const MOST = 1000;
const LETTERS = [...'CDEFGHIJKLMNOPQRSTUVWXYZAB'];
/** Where disks that somebody connects appear on Linux and Mac. */
const DISKS_IN = ['/Volumes', '/media', '/run/media', '/mnt'];
const isWindows = process.platform === 'win32';
/** What systems keep for themselves, and what people hide. */
const isHidden = (name: string): boolean => /^[.$]/.test(name) || name === 'System Volume Information';
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** `data`: to say which disk holds the tables. A backup on the same one is lost together with them. */
export async function listFolders(given: string | null, data: string): Promise<FolderList> {
  const own = await lookAt(data);
  if (given === null) return { path: null, above: null, folders: await beginnings(own), hasMore: false };
  const path = await placeIn(given);
  const folders: FolderPlace[] = [];
  let hasMore = false;
  try {
    for await (const one of await opendir(path)) {
      // A link may lead anywhere. Whoever wants that types the path.
      if (!one.isDirectory() || isHidden(one.name)) continue;
      if (folders.length === MOST) { hasMore = true; break; }
      folders.push({ name: one.name, path: join(path, one.name), kind: 'folder', freeBytes: null, hasData: false });
    }
  } catch (error) { throw refusal(error); }
  const above = dirname(path);
  return { path, above: above === path ? null : above, folders: folders.sort((a, b) => byName.compare(a.name, b.name)), hasMore };
}

/** Checks the name and the folder above. What comes back makes it, at once, so that it can be one with its entry in the audit log. */
export async function newFolder(given: string, name: string): Promise<{ path: string; make(): void }> {
  const path = await placeIn(given);
  const isPossible = !/[\\/:*?"<>|]|[. ]$|^\.+$/.test(name) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);
  if (!isPossible) throw new AppError('invalidValue', phrase('A folder can\'t have this name.'), { path: ['name'] });
  try { if (!(await stat(path)).isDirectory()) throw new Error('not a folder'); } catch (error) { throw refusal(error); }
  return {
    path: join(path, name),
    make() {
      try { mkdirSync(join(path, name)); } catch (error) {
        throw (error as NodeJS.ErrnoException).code === 'EEXIST' ? new AppError('invalidValue', phrase('This folder is there already.'), { path: ['name'] }) : refusal(error, true);
      }
    },
  };
}

/** Only below a disk, or a network drive that somebody has connected here. The address of another computer would make Windows introduce itself there. */
async function placeIn(given: string): Promise<string> {
  if (/^[\\/]{2}/.test(given) || !isAbsolute(given) || (isWindows && !/^[A-Za-z]:[\\/]/.test(given))) throw new AppError('invalidValue', phrase('There is no such folder on the computer that Toastable runs on.'));
  const path = resolve(given);
  // A link in the way may lead to another computer all the same.
  if (isWindows && /^[\\/]{2}/.test(await realPath(path).catch((error: unknown) => { throw refusal(error); }))) throw new AppError('invalidValue', phrase('A folder on another computer needs a drive letter. Connect it as a drive first.'));
  return path;
}
function refusal(error: unknown, isNew = false): AppError {
  const code = (error as NodeJS.ErrnoException).code ?? '';
  if (!['EACCES', 'EPERM', 'EROFS'].includes(code)) return new AppError('invalidValue', phrase('There is no such folder on the computer that Toastable runs on.'));
  return new AppError('invalidValue', isNew ? phrase('Toastable may not write into this folder.') : phrase('Toastable may not look into this folder.'));
}

/** The disks, and the folder of the account that Toastable runs in. */
async function beginnings(own: Look | null): Promise<FolderPlace[]> {
  const place = async (path: string, name: string, kind: FolderPlace['kind']): Promise<FolderPlace[]> => {
    const look = await lookAt(path);
    return look ? [{ name, path, kind, freeBytes: look.freeBytes, hasData: look.device === own?.device }] : [];
  };
  const disks = isWindows ? LETTERS.map((letter) => place(`${letter}:\\`, `${letter}:`, 'disk')) : [place('/', '/', 'disk'), ...(await connected()).map((path) => place(path, parse(path).base, 'disk'))];
  return (await Promise.all([...disks, place(homedir(), parse(homedir()).base, 'home')])).flat();
}
/** In `/media` and `/run/media` each account has a folder of its own in between. */
async function connected(): Promise<string[]> {
  const root = await lookAt('/');
  const found: string[] = [];
  const below = async (folder: string, depth: number): Promise<void> => {
    const list = await listNames(folder);
    for (const path of list.map((name) => join(folder, name))) {
      const look = await lookAt(path);
      if (look && look.device !== root?.device) found.push(path); else if (look && depth > 0) await below(path, depth - 1);
    }
  };
  await Promise.all(DISKS_IN.map((folder) => below(folder, folder.endsWith('media') ? 1 : 0)));
  return found;
}
async function listNames(folder: string): Promise<string[]> {
  const names: string[] = [];
  try { for await (const one of await opendir(folder)) if (one.isDirectory() && !isHidden(one.name) && names.length < 50) names.push(one.name); } catch { /* This system has no such place. */ }
  return names;
}
