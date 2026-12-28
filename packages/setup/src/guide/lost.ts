import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../../../shared/src/language/speech.ts';
import { COPIES, isWholeCopy, lackOf } from '../tables.ts';
import type { Lack } from '../tables.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Context, Page, Routes } from './context.ts';
import { buttons, choice, goTo, note, say, soft, toCopy } from './parts.ts';

/** What the person has to know first: nothing was made anew in place of their tables. */
export const lostWords = (lack: Lack): string => (lack === 'missing'
  ? t('There are no tables in the folder where ShareTable had them. Are they on a disk that isn’t plugged in, or has the folder been moved or renamed?')
  : t('The file with your tables is damaged or empty. ShareTable doesn’t start with it, because it would look as if you had no tables. Nothing was changed.'));
export const damagedHere = (): string => t('The file with the tables in this folder is damaged or empty. Nothing was changed. Choose another folder.');
export const lostTitle = (lack: Lack): string => (lack === 'missing' ? t('ShareTable doesn’t find your tables') : t('Your tables are damaged'));
export const backupChoice = (): Html => choice('backup', t('Bring back a backup'), t('If the tables are nowhere else any more, or damaged.'));
/** In the app, which can't start it. */
export const lostWays = (): Html[] => [goTo('repair', t('Say where the tables are')), goTo('backup', t('Bring back a backup'))];
export const lostNote = (lack: Lack): Html => note('warning', say(lostWords(lack)), h('div', { class: 'buttons' }, lostWays()));

/** The newest that ShareTable made itself, for tables that are damaged. null: none. */
function newestCopy(data: string): string | null {
  const folder = join(data, COPIES);
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => isWholeCopy(data, name)) : [];
  const timeOf = (name: string): string => /\d{4}-\d\d-\d\dT.*$/.exec(name)?.[0] ?? '';
  const [newest] = names.sort((a, b) => timeOf(b).localeCompare(timeOf(a)));
  return newest === undefined ? null : join(folder, newest);
}
function backupPage({ place }: Context): Page | { to: string } {
  if (!place.isInstalled) return { to: '/' };
  const copy = lackOf(place) === 'damaged' ? newestCopy(place.settings.data) : null;
  // The server has said where the last good one is.
  const [known] = (place.copies?.folders ?? []).filter(({ good }) => good !== null).sort((a, b) => (b.good?.at ?? '').localeCompare(a.good?.at ?? ''));
  const example = known?.path ?? (process.platform === 'win32' ? 'E:\\Backups' : '/media/stick/backups');
  return { title: t('Bring back a backup'), body: [
    say(t('A backup is brought back with a command. What is in the folder of your tables now is kept beside it, and nothing is deleted.')),
    h('ol', {},
      h('li', {}, t('Plug in the disk with your backups, or look for their folder.')),
      h('li', {}, process.platform === 'win32' ? t('Press the Windows key and R together, type “cmd” and press Enter. A black window opens, that is normal.') : t('Open a terminal.')),
      h('li', {}, known ? t('Copy this line into it. The last good backup was in {folder}. Then press Enter.', { folder: known.path })
        : t('Copy this line into it, and put the folder of your backups in place of {example}. Then press Enter.', { example }))),
    toCopy('command', t('Command'), `"${place.command}" restore --from "${example}"`), // no text
    say(t('It shows the backups that it finds, asks which one you want, and asks for its password. Then ShareTable starts with it, and everybody signs in again.')),
    copy === null ? null : h('details', {}, h('summary', {}, t('There is also a copy that ShareTable made itself')),
      say(t('It is from before an update or a repair, so what was changed later isn’t in it. Copy this folder to another place, then say where that is.')), h('p', { class: 'card code' }, copy)),
    soft(t('If ShareTable itself is damaged, repair it first: open the setup file and choose “Repair”.')),
    buttons(goTo('./', t('Back'))),
  ].filter((part) => part !== null) };
}
export const lostRoutes: Routes = { '/backup': { get: backupPage } };
