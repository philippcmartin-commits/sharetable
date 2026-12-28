import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { timeOfCopy } from '@sharetable/shared';
import type { BackupList, BackupListFile } from '@sharetable/shared';
import { newestVersion } from '../../data/backups/snapshot.ts';
import { opens } from '../care.ts';
import { DamagedKeyFile, openKeyFile } from '../keyFile.ts';
import { DamagedList, readList } from '../list.ts';
import { DATABASE, KEY, LIST, installationOf } from '../names.ts';
import type { OnBytes } from '../pieces.ts';
import { copyNames, copyOn, fileOn, isIntact, shelfIn } from '../shelf.ts';
import type { Shelf } from '../shelf.ts';

/** A copy as anybody can see it who has the folder. */
export interface CopyInFolder { shelf: Shelf; name: string; at: string; encrypted: boolean; databaseBytes: number }
/** Of every installation in there, newest first. `from`: the folder that was chosen for backups, or the one of an installation inside it. */
export function copiesIn(from: string): CopyInFolder[] {
  const given = resolve(from);
  const own = installationOf(basename(given));
  const shelves = own ? [shelfIn(dirname(given), own)] : readdirSync(given).flatMap((name) => { const found = installationOf(name); return found ? [shelfIn(given, found)] : []; });
  return shelves.flatMap((shelf) => copyNames(shelf).map((name) => ({
    shelf, name, at: timeOfCopy(name) ?? '', encrypted: existsSync(copyOn(shelf, name, KEY)), databaseBytes: lstatSync(copyOn(shelf, name, DATABASE), { throwIfNoEntry: false })?.size ?? 0,
  }))).sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Why a copy can't be used, in whole sentences for whoever sits there. */
export class RestoreProblem extends Error {}
export interface OpenCopy extends CopyInFolder { list: BackupList; /** Of the installation. null: it isn't in the copy. */ installationKey: Buffer | null }
/** `password` null: it is not encrypted. A wrong one throws `WrongPassword`. */
export async function openCopy(copy: CopyInFolder, password: string | null): Promise<OpenCopy> {
  const { shelf, name } = copy;
  try {
    const keys = password === null ? null : await openKeyFile(readFileSync(copyOn(shelf, name, KEY), 'utf8'), password);
    const list = readList(copyOn(shelf, name, LIST), { copy: name, installation: shelf.installation, setKey: keys?.setKey ?? null });
    if (list.version > newestVersion()) throw new RestoreProblem('This copy is from a newer version of ShareTable. Install that one and try again.');
    return { ...copy, list, installationKey: keys?.installationKey ?? null };
  } catch (error) {
    if (error instanceof DamagedKeyFile || error instanceof DamagedList) throw new RestoreProblem(`${error.message}. Choose another copy.`);
    throw error;
  }
}

/** Reads everything that the copy needs, so that nothing is written before it is known to be good. A damaged database throws, damaged files are the answer. */
export function checkCopy({ shelf, name, list }: OpenCopy, onBytes: OnBytes): BackupListFile[] {
  if (list.keyFile && !isIntact(copyOn(shelf, name, KEY), list.keyFile)) throw new RestoreProblem('The file with the key is damaged. Choose another copy.');
  const database = copyOn(shelf, name, DATABASE);
  if (!isIntact(database, list.database, onBytes) || !opens(database, list.database.key)) throw new RestoreProblem('The database of this copy is damaged. Choose another copy.');
  return list.files.filter((file) => { const path = fileOn(shelf, file.name); return !isIntact(path, file, onBytes) || !opens(path, file.key); });
}
export const bytesOf = ({ list }: Pick<OpenCopy, 'list'>): number => list.database.size + list.files.reduce((all, { size }) => all + size, 0);
