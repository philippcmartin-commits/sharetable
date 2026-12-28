import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { Job } from './install.ts';
import type { Place, Settings } from './place.ts';
import { Refusal, messageOf } from './refusal.ts';
import { isName } from './systems/system.ts';
import { hasTables, ownCopy } from './tables.ts';

/** Folders of programs that copy to a cloud. Google Drive has a disk of its own with such a folder in it, named in the language of the person. */
const CLOUD = /[\\/](Dropbox|Google Drive|iCloudDrive|Mobile Documents|My Drive|Meine Ablage|Mon Drive|Shared drives|Geteilte Ablagen|Drive partagés)([\\/]|$)/i;
/** `EPERM` is what Windows says. */
const NO_RIGHTS = new Set(['EACCES', 'EPERM', 'EROFS']);
const codeOf = (error: unknown): string => (error as { code?: string }).code ?? '';

/** Nobody else with an account on this computer may look into it or change it. A folder with something in it stays as its owner has it. */
export function makeOwn(folder: string, { system, warn }: Pick<Job, 'system' | 'warn'>, isOurs = false): void {
  if (!isOurs && existsSync(folder) && readdirSync(folder).length > 0) return;
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  try { system.closeToOthers(folder); } catch (error) { warn('readable', `Other accounts of this computer may be able to read ${folder}. ${messageOf(error)}`); }
}
export function makeDataFolder(folder: string, job: Pick<Job, 'system' | 'warn'>): void {
  try { makeOwn(folder, job); } catch (error) { if (NO_RIGHTS.has(codeOf(error))) throw noRights(folder); throw error; }
}
const noRights = (folder: string): Refusal => new Refusal('dataClosed', `This account may not work in ${folder}. Choose another folder with --data`);
export const notEmpty = (place: Place): Refusal => new Refusal('folderNotEmpty', `${place.folder} isn't empty. Choose a folder of its own with --to`);

const isIn = (inner: string, outer: string): boolean => { const way = relative(resolve(outer), resolve(inner)); return way === '' || (!way.startsWith('..') && !isAbsolute(way)); };

/** Where it leads in truth: the letter of a network drive stands for another computer, and a link in a folder can lead anywhere. `realPath`: tests have no network drive. */
function realPlace(folder: string, realPath: (path: string) => string): string {
  let there = resolve(folder);
  const missing: string[] = [];
  while (!existsSync(there)) {
    const above = dirname(there);
    if (above === there) throw new Refusal('dataPath', `There is no ${there} on this computer`);
    missing.unshift(relative(above, there));
    there = above;
  }
  try {
    // Also the folder above a new one: nothing can be made in a file.
    if (!statSync(there).isDirectory()) throw new Refusal('dataIsFile', `${there} is a file and no folder`);
    if (missing.length === 0) readdirSync(there);
    return join(realPath(there), ...missing);
  } catch (error) { if (NO_RIGHTS.has(codeOf(error))) throw noRights(there); throw error; }
}

export function needGoodFolders(place: Place, { data, name }: Pick<Settings, 'data' | 'name'>, realPath: (path: string) => string = realpathSync.native): void {
  if (!isName(name)) throw new Error('The name may have letters, digits and "-"');
  if (/\p{Cc}/u.test(place.folder + data)) throw new Refusal('dataPath', 'The name of a folder has a sign in it that can\'t be shown');
  if (existsSync(place.folder) && readdirSync(place.folder).length > 0 && !place.isLeftOver && !place.isUntried) throw notEmpty(place);
  needFolderForData(place, data, realPath);
}
export function needFolderForData(place: Place, data: string, realPath: (path: string) => string = realpathSync.native): void {
  if (/\p{Cc}/u.test(data) || !isAbsolute(data)) throw new Refusal('dataPath', 'Say the whole path of the data folder');
  needGoodData(data, place);
  const real = realPlace(data, realPath);
  if (real !== resolve(data)) needGoodData(real, place);
  // People find them when they look for the file with their tables. With one of them everything since then would seem to be gone.
  const copy = ownCopy(resolve(data)) ?? ownCopy(real);
  if (copy) throw new CopyRefused(data, copy.real);
}
/** Something else that lies there would be mixed up with the tables. */
export const hasOtherThings = (folder: string): boolean => existsSync(folder) && !hasTables(folder) && readdirSync(folder).length > 0;
function needGoodData(data: string, place: Place): void {
  if (isIn(data, place.folder) || isIn(place.folder, data)) throw new Refusal('dataInProgram', 'Program and data need two folders, neither inside the other, so that removing one never touches the other');
  if (/^[\\/]{2}/.test(data)) throw new Refusal('dataOnNetwork', 'The data can\'t be on a network drive: the database would be damaged. Backups can.');
  const isSynced = CLOUD.test(data) || [process.env['OneDrive'], process.env['OneDriveCommercial']].some((folder) => folder && isIn(data, folder));
  if (isSynced) throw new Refusal('dataInCloud', `${data} is copied to a cloud while it is used, and that damages databases. Choose another folder with --data. Backups may go there.`);
}
/** `real`: where the tables probably are. null: nobody knows, because it is a backup. */
export class CopyRefused extends Refusal {
  readonly real: string | null;
  constructor(data: string, real: string | null) {
    super('dataIsCopy', `${data} is a copy that ShareTable has made itself. ${real === null ? 'A backup is brought back with restore --from <folder>'
      : `The tables themselves are probably in ${real}. To use the copy all the same, copy it into a folder of its own`}`);
    this.real = real;
  }
}
