import type { CopiesMessage } from '../../../server/src/app/parent.ts';
import { t } from '../../../shared/src/language/speech.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Context, Page, Routes } from './context.ts';
import { line } from './glance.ts';
import { toPage } from './inShareTable.ts';
import { sizeText, whenText } from './moments.ts';
import { buttons, goTo, note, say, soft, toCopy } from './parts.ts';

type Copies = CopiesMessage['copies'];
type Folder = Copies['folders'][number];
/** In the words of the page "Backups" in ShareTable (`packages/web/src/admin/backupTexts.ts`). */
const problemText = (reason: NonNullable<Folder['problem']>): string => {
  switch (reason) {
    case 'folderMissing': return t('The folder can’t be found. If it is on a stick or a network drive, connect it. ShareTable looks again every few minutes.');
    case 'insideData': return t('This path leads into the folder with the data or the program now, for example because a link was changed. Choose another folder.');
    case 'notWritable': return t('ShareTable may not write into this folder.');
    case 'noSpace': return t('There is not enough space on this disk.');
    case 'noSpaceHere': return t('There is not enough space beside the data to prepare the backup.');
    case 'inUse': return t('Another ShareTable is writing into this folder at the moment.');
    case 'notReadBack': return t('What was written came back different. This disk may be failing, so use another one.');
    case 'databaseDamaged': return t('The database that is in use didn’t pass its check. Keep the older backups. They are the good ones.');
    case 'stopped': return t('It was stopped before it was finished.');
    case 'failed': return t('It didn’t work. The file logs/server.log in the data folder says why.');
  }
};
const folderCard = ({ path, good, copies, damaged, problem }: Folder): Html => h('div', { class: 'card' },
  h('h3', {}, path),
  h('dl', {},
    line(t('Last good one'), good === null ? t('There is none') : t('{when} ({size})', { when: whenText(good.at), size: sizeText(good.bytes) })),
    line(t('Good ones there'), String(copies)), damaged > 0 ? line(t('Damaged ones there'), String(damaged)) : []),
  damaged > 0 ? note('warning', say(t('Damaged ones can’t be brought back completely. Don’t rely on them, and look whether this disk is all right.'))) : null,
  problem === null ? null : note('warning', say(t('The last try didn’t work.'), ' ', problemText(problem))));

const backups = ({ folders }: Copies): Html[] => [
  h('h2', {}, t('Backups')),
  soft(t('Copies of everything, for when this computer breaks.')),
  ...(folders.length === 0 ? [note('warning', say(t('There are none. If this computer breaks, your tables are gone. Choose a folder on another disk or a stick.')))] : folders.map(folderCard)),
  toPage('backups', folders.length === 0 ? t('Choose a folder in ShareTable') : t('Open “Backups” in ShareTable'), folders.length === 0),
];
const snapshots = ({ bases }: Copies): Html[] => [
  h('h2', {}, t('Snapshots')),
  soft(t('How a base was at one moment. ShareTable takes one a day by itself if something in the base has changed.')),
  ...(bases.length === 0 ? [say(t('There are none so far.'))] : bases.map(({ id, name, snapshots: taken }) => h('div', { class: 'card' },
    h('h3', {}, name),
    h('ul', {}, taken.map(({ at, isByHand }) => h('li', {}, isByHand ? t('{when}, taken by hand', { when: whenText(at) }) : t('{when}, taken by itself', { when: whenText(at) })))),
    toPage(id, t('Open in ShareTable'))))),
];

function copiesPage({ place }: Context): Page {
  const { copies } = place;
  return { title: t('Copies of your tables'), body: [
    say(t('Here you only look. To bring something back or to delete it, open it in ShareTable and sign in there.')),
    ...(place.isRunning || copies === null ? [] : [soft(t('ShareTable isn’t running. This is how it was the last time.'))]),
    ...(copies === null ? [say(t('ShareTable hasn’t said yet which ones there are. Start it, then look here again.'))] : [...backups(copies), ...snapshots(copies)]),
    h('details', {}, h('summary', {}, t('Bringing a whole backup back')),
      say(t('That puts all tables back to the day of the backup. What is there now is kept beside it. Nobody can work with ShareTable meanwhile.')),
      toCopy('restore', t('Type this in a terminal, with the folder of your backups at the end'), `"${place.command}" restore --from "${copies?.folders[0]?.path ?? t('folder of the backups')}"`)), // no text
    buttons(goTo('home', t('Back'))),
  ] };
}

export const copiesRoutes: Routes = { '/copies': { get: (context) => (context.place.isInstalled ? copiesPage(context) : { to: '/home' }) } };
