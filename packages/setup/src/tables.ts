import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import type { Place } from './place.ts';
import { Refusal } from './refusal.ts';

export const DATABASE = 'toastable.db';
/** Until 0.6.0. The server gives them the new name when it starts. */ export const FORMER = 'sharetable.db';
export const WAITING = `${DATABASE}-wal`;
/** Where copies lie that Toastable makes before it changes something. */
export const COPIES = 'before-update';
/** Written last, so a copy that was cut off is never taken for a whole one. */
export const COMPLETE = 'complete';

/** `empty`: a file without anything in it. `damaged`: no database, half of one, or that of another program. `closed`: it is there, but just now nobody can read it. */
type Tables = 'missing' | 'empty' | 'damaged' | 'ours' | 'closed';
/** What a Toastable of any version has. */
const OURS = ['settings', 'setup', 'users'];
/** SQLite says so if the content is wrong. Everything else is about the disk, the rights or another program. */
const [CORRUPT, NOT_A_DATABASE] = [11, 26];
const BUSY_MS = 2000;

/** Only reads, also while a server works with it or after one was cut off. The database and what waits beside it stay as they are, byte for byte. */
export function lookAtTables(folder: string): Tables {
  const file = join(folder, existsSync(join(folder, FORMER)) && !existsSync(join(folder, DATABASE)) ? FORMER : DATABASE);
  let db: DatabaseSync | undefined;
  try {
    const size = sizeOf(file);
    if (size === null) return 'missing';
    if (!statSync(file).isFile()) return 'damaged';
    if (size === 0) return 'empty';
    const address = pathToFileURL(file);
    // The index beside it is only made or changed if there is no other way to see what waits: a server that runs has made it already.
    if (sizeOf(`${file}-shm`) !== null) address.search = 'readonly_shm=1';
    else if (!sizeOf(`${file}-wal`)) address.search = 'immutable=1';
    db = new DatabaseSync(address, { readOnly: true, timeout: BUSY_MS });
    const names = new Set(db.prepare('SELECT name FROM sqlite_schema WHERE type = \'table\'').all().map(({ name }) => name));
    return names.size === 0 ? 'empty' : OURS.every((name) => names.has(name)) ? 'ours' : 'damaged';
  } catch (error) {
    // The other digits say more about the same.
    return [CORRUPT, NOT_A_DATABASE].includes(((error as { errcode?: number }).errcode ?? 0) & 0xff) ? 'damaged' : 'closed';
  } finally { db?.close(); }
}
/** null: it isn't there. */
function sizeOf(file: string): number | null {
  try { return statSync(file).size; } catch (error) { if (['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '')) return null; throw error; }
}
/** Tables of a Toastable that was here before. Also if nobody can read them just now. */
export const hasTables = (folder: string): boolean => ['ours', 'closed'].includes(lookAtTables(folder));

export const isWholeCopy = (data: string, name: string): boolean => existsSync(join(data, COPIES, name, COMPLETE)) && hasTables(join(data, COPIES, name));
/** What a folder of backups has in it (`packages/server/src/backup/names.ts`). */
const BACKUP = /^(?:toastable|sharetable)-[a-f0-9]{16}$/;
/** `real`: the folder that it was probably made of. A copy that somebody has taken elsewhere is theirs. null: nothing that Toastable made itself as a copy. */
export function ownCopy(folder: string): { real: string | null } | null {
  if (existsSync(folder) && statSync(folder).isDirectory() && readdirSync(folder).some((name) => BACKUP.test(name))) return { real: null };
  for (let [inner, above] = [folder, dirname(folder)]; inner !== above; [inner, above] = [above, dirname(above)]) {
    if (BACKUP.test(basename(inner))) return { real: null };
    // In the folder of the tables there are also the snapshots, and for a while what a backup is made of.
    if (basename(inner) === COPIES || (['snapshots', 'backups'].includes(basename(inner)) && lookAtTables(above) !== 'missing')) return { real: above };
    // Named so by `restore`. If the other one is gone, this may be all that is left.
    const real = inner.replace(/-(before|restored)-\d{4}(-\d\d){5}$/, '');
    if (real !== inner && hasTables(real)) return { real };
  }
  return null;
}

/** Why the server isn't started: with an empty folder it would make new tables, and people would think that theirs are gone. */
export type Lack = 'missing' | 'damaged';
/** With what somebody can do about it, for the commands. The window says it in its own words. */
export function lostTables(data: string, lack: Lack): Refusal {
  const [why, what] = lack === 'missing' ? ['tablesMissing', `There are no tables in ${data} any more. If they are on a disk that isn't connected, connect it and start again.`] as const
    : ['tablesDamaged', `The file ${DATABASE} in ${data} is damaged or empty.`] as const;
  return new Refusal(why, `${what} Toastable wasn't started, because it would show empty tables. Nothing was changed.
  They are in another folder:  start --data <folder>
  Bring back a backup:         restore --from <folder with the backups>
  Begin with empty tables:     start --data <new folder> --empty`);
}
/** A restored backup is just taking the place of the tables. The next start ends that. */
export const isMoving = ({ swap }: Place): boolean => swap !== null && (existsSync(swap.restored) || existsSync(swap.before));
/** Whether an update that isn't decided can go back to the tables from before. */
export const canGoBack = ({ trial }: Place, data: string): boolean => trial !== null && isWholeCopy(data, trial.copy);
/** What is wrong with the tables, so that only a person can help. null: nothing, or the next start puts it right. */
export const lackOf = (place: Place): Lack | null => (place.settingsFound !== null && canGoBack(place, place.settingsFound.data) ? null : troubleWith(place));
/** What is wrong with them just now. null: nothing, or there have never been any (`Place.beginsIn`). */
export function troubleWith(place: Place): Lack | null {
  const { settingsFound } = place;
  if (settingsFound === null || isMoving(place)) return null;
  const { data } = settingsFound;
  const now = lookAtTables(data);
  if (now === 'ours' || now === 'closed') return null;
  // Its folder was made with it. If that is gone, somebody has moved it, or its disk isn't there.
  if (now !== 'damaged' && place.beginsIn === data && existsSync(data)) return null;
  return now === 'missing' ? 'missing' : 'damaged';
}
