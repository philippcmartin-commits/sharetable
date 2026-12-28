import { phrase, t } from '../../../shared/src/language/speech.ts';
import { compareVersions } from '../../../shared/src/model/versions.ts';
import { hasOtherThings, needFolderForData } from '../folders.ts';
import { lookAt } from '../found.ts';
import type { Found } from '../found.ts';
import { update, versionOf } from '../install.ts';
import { goOnWith, repair } from '../repair.ts';
import type { Repaired } from '../repair.ts';
import { hasTables, lookAtTables } from '../tables.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import { jobOf } from './context.ts';
import type { Context, Page, Routes } from './context.ts';
import { freePort } from './create.ts';
import { foreignText, openHere, showItself, toMenu } from './local.ts';
import { backupChoice, damagedHere, lostWords } from './lost.ts';
import { button, buttons, checkbox, form, goTo, note, problemNote, say, soft } from './parts.ts';
import { reasonFor } from './reasons.ts';

/** What this file can do with the ShareTable that is here. `none`: the file is the older one. `find`: the app is part of what would be repaired, so it can only be told where the tables are. */
type Plan = 'repair' | 'update' | 'find' | 'none';
export function planFor(context: Context): { found: Found; plan: Plan } | null {
  const found = lookAt(context, context.wanted.name);
  if (!found) return null;
  if (context.mode === 'app') return { found, plan: found.lack === null ? 'none' : 'find' };
  const order = found.version === null ? 0 : compareVersions(versionOf(context.release), found.version);
  return { found, plan: order === 0 ? 'repair' : order > 0 ? 'update' : 'none' };
}

/** Nobody is asked about what is so anyway, or is put back anyway. */
function autostartQuestion({ system, place, wanted }: Context, { settings }: Found): Html | null {
  const now = system.startsItself(settings?.name ?? wanted.name, place.command);
  return now === 'on' || now === 'damaged' ? null : now === 'foreign' ? soft(foreignText())
    : checkbox('autostart', false, t('Start ShareTable whenever I sign in'), t('It doesn’t do that at the moment. Choose this only if you want it: maybe somebody switched it off on purpose.'));
}

function askPage(context: Context, found: Found, plan: Plan, { folder = found.settings?.data ?? context.wanted.data, wrong }: { folder?: string; wrong?: string } = {}): Page {
  const asks = found.asksForTables;
  const mine = versionOf(context.release);
  return { title: found.lack === 'damaged' ? t('Your tables are damaged') : asks ? t('Where are your tables?') : t('Repair ShareTable'), body: [
    wrong === undefined ? null : problemNote(wrong),
    ...(!asks ? [] : [
      say(found.settings === null
        ? t('ShareTable no longer knows in which folder your tables are, because its settings are missing or damaged. Nothing was deleted. Say where they are, and it goes on with them.')
        : lostWords(found.lack ?? 'missing')),
      found.settings === null ? null : h('p', { class: 'card code' }, found.settings.data),
      found.settings === null ? null : backupChoice(),
    ]),
    plan === 'find' ? null : plan === 'update' ? soft(t('Your tables stay. They are copied first, and if the new version doesn’t start, the old one comes back. Nobody can work with it for about a minute.'))
      : say(t('This puts back everything that belongs to the program, and starts it. Your tables stay where they are: they are copied first, and nothing in them is changed. Nobody can work with it for about a minute.')),
    form('repair',
      ...(!asks ? [] : [
        h('label', { class: 'field', for: 'folder' }, t('Folder of your tables')),
        h('input', { type: 'text', id: 'folder', name: 'folder', value: folder, required: true, spellcheck: 'false', autocomplete: 'off',
          'aria-describedby': wrong === undefined ? 'about' : 'wrong about', 'aria-invalid': wrong === undefined ? null : 'true' }),
        h('p', { class: 'soft', id: 'about' }, hasTables(folder) ? t('There are tables in this folder. Are they yours? Otherwise write the whole name of another one.')
          : t('Write its whole name. The file “{file}” is in it. If you want to begin with empty tables, write the name of a new folder.', { file: 'sharetable.db' })),
      ]),
      plan === 'repair' ? autostartQuestion(context, found) : null,
      buttons(button(plan === 'update' ? t('Update to version {mine}', { mine }) : plan === 'find' ? t('Go on with this folder') : t('Repair'), { isMain: true }), goTo('./', t('Back')))),
  ].filter((part) => part !== null) };
}

/** Nobody shall take an empty ShareTable for their own and think that everything is gone. */
const emptyPage = (folder: string, autostart: string): Page => ({ title: t('There are no tables in this folder'), body: [
  h('p', { class: 'card code' }, folder),
  say(t('ShareTable can begin there with empty tables. It then doesn’t show the tables from before, and everybody needs a new account. They stay wherever they are.')),
  note('warning', say(t('Do you want your tables back? Then go back and look for their folder first.'))),
  form('repair', h('input', { type: 'hidden', name: 'folder', value: folder }), h('input', { type: 'hidden', name: 'empty', value: 'yes' }), h('input', { type: 'hidden', name: 'autostart', value: autostart }),
    buttons(goTo('repair', t('Back'), true), button(t('Begin with empty tables')))),
] });

function done({ files, command, current, settings, autostart, copy, data, state }: Repaired, { troubles, known }: Context): Html[] {
  return [
    files ? t('The program files were missing or damaged. They are whole again.') : t('The program files are whole. They stayed as they were.'),
    command ? t('What starts ShareTable was missing or damaged. It is back.') : null,
    current ? t('ShareTable knows again which version runs.') : null,
    settings ? t('ShareTable knows again where your tables are.') : null,
    !troubles.has('menu') ? t('ShareTable is in the menu of this computer.') : t('It isn’t in the menu of this computer. To open it later, open the setup file again.'),
    !known.desktop ? null : troubles.has('desktop') ? t('The icon on the desktop couldn’t be put back.') : t('ShareTable is on the desktop.'),
    autostart === 'back' ? t('It starts by itself again when you sign in to this computer. That was damaged.') : null,
    autostart === 'kept' || autostart === 'on' ? t('It starts by itself when you sign in to this computer.') : null,
    autostart === 'off' ? t('It doesn’t start by itself when you sign in to this computer. That stayed as it was.') : null,
    autostart === 'refused' ? t('It doesn’t start by itself when you sign in to this computer, because the computer doesn’t allow that. Open ShareTable yourself each time, or ask whoever looks after this computer.') : null,
    copy === null ? null : t('Your tables were copied before anything else.'),
    t('ShareTable runs and answers at {address}.', { address: state.url ?? '' }),
    t('Your tables are in {folder}.', { folder: data }),
  ].filter((line) => line !== null).map((line) => h('li', {}, line));
}
/** Our rule is only looked at. Changing it needs an administrator, so that is a page of its own. */
async function isFirewallClosed({ place, computer }: Context): Promise<boolean> {
  const port = place.state?.door?.port;
  if (typeof port !== 'number' || computer.firewall === 'none') return false;
  return !(await computer.hasOpened(port) ?? place.settings.openPort === port);
}
/** What this system doesn't show. */
const firewallUnseen = ({ computer }: Context): Html[] => (computer.firewall === 'byHand' ? [soft(t('ShareTable can’t look into the firewall of this computer. If others don’t get in any more, look there.'))]
  : computer.firewall === 'none' ? [soft(t('This computer may ask again whether ShareTable may accept connections from others. Choose “Allow” if they shall get in.'))] : []);
async function repairedPage(context: Context, repaired: Repaired): Promise<Page> {
  return { title: t('ShareTable is repaired'), body: [
    h('ul', {}, done(repaired, context)),
    ...(repaired.copy === null ? [] : [h('details', {},
      h('summary', {}, t('Where the copy of your tables is')), h('p', { class: 'card code' }, repaired.copy),
      soft(t('You can delete it when everything is as you know it.')))]),
    ...(await isFirewallClosed(context) ? [note('warning', say(t('The firewall of this computer may still keep others out.')),
      h('p', {}, goTo(context.computer.firewall === 'asks' ? 'firewall' : 'firewall-closed', t('Change that'))))] : []),
    ...(typeof context.place.state?.door?.port === 'number' ? firewallUnseen(context) : []),
    form('repaired', buttons(button(t('Open ShareTable'), { isMain: true }))),
  ] };
}

export const repairRoutes: Routes = {
  '/repair': {
    get: (context) => {
      const here = planFor(context);
      return !here || here.plan === 'none' ? { to: '/' } : askPage(context, here.found, here.plan);
    },
    post: async (context, { form: given }) => {
      const here = planFor(context);
      if (!here || here.plan === 'none') return { to: '/' };
      const { found, plan } = here;
      const { place, wanted } = context;
      const [tables, isEmpty, autostart] = [(given.get('folder') ?? '').trim(), given.get('empty') === 'yes', given.get('autostart') ?? ''];
      if (found.asksForTables) {
        const again = (wrong: string): Page => askPage(context, found, plan, { folder: tables, wrong });
        try { needFolderForData(place, tables); } catch (error) { const { what, next } = reasonFor(error); return again(`${what} ${next}`); }
        if (['damaged', 'empty'].includes(lookAtTables(tables))) return again(damagedHere());
        if (hasOtherThings(tables)) return again(t('There are no tables of ShareTable in this folder, but other things. Look for the one that has the file “{file}” in it.', { file: 'sharetable.db' }));
        if (!hasTables(tables) && !isEmpty) return emptyPage(tables, autostart);
      }
      const answer = { ...(found.asksForTables ? { tables, isEmpty } : {}), name: wanted.name, port: await freePort(wanted.port) };
      context.troubles.clear();
      if (plan === 'find') {
        context.work.start(phrase('Opening ShareTable'), phrase('This can take a few minutes.'), async () => { await goOnWith(jobOf(context), answer); return openHere(context); });
      } else if (plan === 'update') {
        context.work.start(phrase('Updating ShareTable'), phrase('The tables are copied, then the new version starts. This can take a few minutes.'), async () => {
          await update(jobOf(context), answer);
          await toMenu(context);
          return openHere(context);
        });
      } else {
        context.work.start(phrase('Repairing ShareTable'), phrase('The tables are copied, the program files are put back, then ShareTable starts. This can take a few minutes.'), async () => {
          context.repaired = await repair(jobOf(context), { ...answer, autostart: autostart === 'yes', addToMenu: () => showItself(context) });
          return { to: '/repaired' };
        });
      }
      return { to: '/working' };
    },
  },
  '/repaired': {
    get: (context) => (context.repaired === null || !context.place.isInstalled ? { to: '/' } : repairedPage(context, context.repaired)),
    post: (context) => {
      if (context.repaired === null) return { to: '/' };
      context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context));
      return { to: '/working' };
    },
  },
};
