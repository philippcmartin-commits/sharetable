import { resolve } from 'node:path';
import { phrase, t } from '../../../shared/src/language/speech.ts';
import { USES } from '../app/known.ts';
import type { Use } from '../app/known.ts';
import { hasOtherThings, needGoodFolders } from '../folders.ts';
import { alone, install, isFree, needNoDamage } from '../install.ts';
import type { Place } from '../place.ts';
import { hasTables } from '../tables.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { News } from '../window/server.ts';
import { jobOf } from './context.ts';
import type { Context, Page, Routes } from './context.ts';
import { openHere, portForOthers, showItself } from './local.ts';
import { damagedHere } from './lost.ts';
import { answer, button, buttons, form, goTo, note, problemNote, say, soft, toCopy } from './parts.ts';
import { reasonFor } from './reasons.ts';
import { wishes } from './switches.ts';

/** How many ports are tried if the usual one is taken. */
const MORE_PORTS = 20;

function computerPage({ use }: Context, wrong?: string): Page {
  const one = (value: Use, name: string, meaning: string): Html => answer('use', value, value === use, name, meaning);
  return { title: t('What is this computer?'), body: [
    wrong === undefined ? null : problemNote(wrong),
    form('computer',
      h('fieldset', {}, h('legend', { class: 'unseen' }, t('What is this computer?')),
        one('me', t('My own, only for me'), t('Only this computer can open your tables. You can change that later.')),
        one('others', t('One at home or in an office, and others shall join'), t('Others use it in their browser, in the same network. They can work with it while this computer is on.')),
        one('always', t('One that is always on, for all of us'), t('The same, and the computer doesn’t go to sleep. This is best for a team.')),
        one('public', t('One that people reach over the internet'), t('At an address of your own domain, such as app.example.com, for people anywhere. First comes your account, then this program helps you with the address.'))),
      buttons(button(t('Go on|to the next question'), { isMain: true }), goTo('./', t('Back')))),
  ].filter((part) => part !== null) };
}

function dataPage(context: Context, folder = context.wanted.data, wrong?: string): Page {
  const { wanted } = context;
  return { title: t('Where shall your tables go?'), body: [
    wrong === undefined ? null : problemNote(wrong),
    form('data',
      h('label', { class: 'field', for: 'folder' }, t('Folder')),
      h('input', { type: 'text', id: 'folder', name: 'folder', value: folder, required: true, spellcheck: 'false', autocomplete: 'off',
        'aria-describedby': wrong === undefined ? 'about' : 'wrong about', 'aria-invalid': wrong === undefined ? null : 'true' }),
      h('p', { class: 'soft', id: 'about' }, t('This folder is a good place. If you want another one, write its whole name. It has to be on this computer, and not in OneDrive, Dropbox or another cloud.')),
      hasTables(wanted.data) && folder === wanted.data ? note('plain', say(t('There are tables from before in this folder. ShareTable copies them first, then it goes on with them.'))) : null,
      ...wishes(context),
      say(t('ShareTable now installs itself. You need no administrator for it.')),
      buttons(button(t('Install'), { isMain: true }), goTo('computer', t('Back')))),
  ].filter((part) => part !== null) };
}
/** Until it has run for the first time, all of this may be answered anew. A damaged one is repaired, never made anew beside its tables. */
const isDecided = (place: Place): boolean => place.isThere && !place.isUntried;

export async function freePort(first: number): Promise<number> {
  for (let port = first; port < first + MORE_PORTS; port += 1) if (await isFree(port)) return port;
  return first;
}
async function create(context: Context, data: string): Promise<News> {
  const { wanted, computer, troubles, known, wishes: { autostart, desktop } } = context;
  troubles.clear();
  known.desktop = desktop && computer.desktop === 'icon';
  await install(jobOf(context), { data, port: await freePort(wanted.port), name: wanted.name }, { autostart, addToMenu: () => showItself(context) });
  return troubles.size > 0 ? { to: '/not-all' } : firewallNext(context) ?? openHere(context, true);
}
/** Where it goes on. null: ShareTable can be opened now. */
const firewallNext = ({ computer, use }: Context): { to: string } | null => (use === 'me' || use === 'public' || computer.firewall === 'none' ? null : { to: computer.firewall === 'asks' ? '/firewall' : '/firewall-closed' });

const notAllPage = ({ troubles }: Context): Page => ({ title: t('ShareTable is installed, but not everything worked'), body: [
  troubles.has('autostart') ? say(t('It doesn’t start by itself when you sign in to this computer, because the computer doesn’t allow that. Open ShareTable yourself each time, or ask whoever looks after this computer.')) : null,
  troubles.has('readable')
    ? say(t('Other people with an account on this computer may be able to read its folders: this disk has no rights for single accounts. If that matters, remove ShareTable and install it again with a folder on another disk.'))
    : null,
  troubles.has('menu') ? say(t('It isn’t in the menu of this computer. To open it later, open the setup file again.')) : null,
  troubles.has('desktop') ? say(t('It isn’t on the desktop, because the computer didn’t allow that. You find it in the menu.')) : null,
  form('not-all', buttons(button(t('Go on|to the next question'), { isMain: true }))),
].filter((part) => part !== null) });

/** One of our rules is enough. If the port is another one now, the old one closes a way that only another program could use. */
const oldPort = ({ place }: Context, port: number): number | undefined => (place.settings.openPort === port ? undefined : place.settings.openPort);
const firewallPage = (context: Context, port: number): Page => ({ title: t('Let others through the firewall'), body: [
  say(t('ShareTable is installed. So that other computers can reach it, the firewall of this one has to let them through, at one single place and only in private networks.')),
  say(t('Windows now asks for an administrator. If you are one, choose “Yes”. The question names a program of Windows itself, “Network Command Shell”.')),
  oldPort(context, port) === undefined ? null : say(t('It asks twice, because the place has changed: the old one is closed first.')),
  note('warning', say(t('Does this computer belong to a company? Then ask whoever looks after the computers there whether you may do this.'))),
  form('firewall', buttons(button(t('Allow it'), { isMain: true, name: 'do', value: 'allow' }), button(t('Go on without it'), { name: 'do', value: 'skip' }))),
  publicWifi(),
].filter((part) => part !== null) });
export const publicWifi = (): Html => soft(
  t('If others still can’t get in later, Windows may take your Wi-Fi for a public one.'), ' ',
  t('Open its settings, “Network & internet”, “Wi-Fi”, the properties of your network, and choose “Private network”. Do that only at home or in your office, never in a café or hotel.'),
);
async function firewallByHandPage(context: Context, port: number): Promise<Page> {
  const { computer } = context;
  const old = oldPort(context, port);
  const { name, open } = await computer.firewallByHand(port);
  if (name === null) {
    return { title: t('Look at the firewall'), body: [
      say(t('No firewall was found that is switched on. ShareTable knows ufw and firewalld. If this computer has another one, it has to let others in at port {port}.', { port: String(port) })),
      // Then the first page doesn't go on asking for it.
      form('firewall', buttons(button(t('Go on|to the next question'), { isMain: true, name: 'do', value: 'done' }))),
    ] };
  }
  const lines = [...(old === undefined ? [] : [(await computer.firewallByHand(old)).close]), open];
  return { title: t('The firewall is still closed'), body: [
    say(t('That does no harm: you can use ShareTable on this computer now. Others can join once somebody has opened the firewall.')),
    say(t('Send this to whoever looks after this computer. It opens one single place, which ShareTable needs:')),
    toCopy('command', t('For an administrator'), lines.join('\n')),
    form('finish', buttons(button(t('Go on|to the next question'), { isMain: true }), computer.firewall === 'asks' ? goTo('firewall', t('Try again')) : null)),
    computer.firewall === 'asks' ? null : form('firewall', buttons(button(t('It is open now'), { name: 'do', value: 'done' }))),
  ].filter((part) => part !== null) };
}

export const createRoutes: Routes = {
  '/computer': {
    get: (context) => (isDecided(context.place) ? { to: '/' } : computerPage(context)),
    post: (context, { form: given }) => {
      const use = USES.find((one) => one === given.get('use'));
      if (!use) return computerPage(context, t('Choose one of them.'));
      context.use = context.known.use = use;
      return { to: '/data' };
    },
  },
  '/data': {
    get: (context) => (isDecided(context.place) ? { to: '/' } : context.use === null ? { to: '/computer' } : dataPage(context)),
    post: (context, { form: given }) => {
      if (context.use === null) return { to: '/computer' };
      const typed = (given.get('folder') ?? '').trim();
      context.wishes = { autostart: given.get('autostart') === 'yes', desktop: given.get('desktop') === 'yes' };
      try { needGoodFolders(context.place, { data: typed, name: context.wanted.name }); } catch (error) { const { what, next } = reasonFor(error); return dataPage(context, typed, `${what} ${next}`); }
      const data = resolve(typed);
      try { needNoDamage(context.place, data); } catch { return dataPage(context, typed, damagedHere()); }
      if (context.place.beginsIn !== data && hasOtherThings(data)) return dataPage(context, typed, t('This folder has other things in it. Choose one that doesn’t exist yet: ShareTable makes it.'));
      context.work.start(phrase('Installing ShareTable'), phrase('This takes about a minute. Your virus scanner may look at the program first.'), () => create(context, data));
      return { to: '/working' };
    },
  },
  '/not-all': {
    get: (context) => (context.place.isInstalled && context.troubles.size > 0 ? notAllPage(context) : { to: '/' }),
    post: (context) => (context.place.isInstalled ? firewallNext(context) ?? finish(context) : { to: '/' }),
  },
  '/firewall': {
    get: async (context) => (context.place.isInstalled ? firewallPage(context, await portForOthers(context)) : { to: '/' }),
    post: async (context, { form: given }) => {
      if (!context.place.isInstalled) return { to: '/' };
      const { computer, place, work } = context;
      const wish = given.get('do');
      const port = await portForOthers(context);
      const old = oldPort(context, port);
      const remember = (openPort: number | null): Promise<void> => alone(place, () => {
        const { openPort: _, ...rest } = place.settings;
        place.settings = openPort === null ? rest : { ...rest, openPort };
        return Promise.resolve();
      });
      if (wish === 'done' && computer.firewall === 'byHand') {
        await remember(port);
        return context.mode === 'app' ? { to: '/' } : finish(context);
      }
      if (wish !== 'allow') return { to: '/firewall-closed' };
      work.start(phrase('Opening the firewall'), phrase('Windows asks you now. The question may be behind this window: look at the bar at the bottom of the screen.'), async () => {
        if (old !== undefined) {
          if (await computer.closeFirewall(old, place) !== 'done') return { to: '/firewall-closed' };
          await remember(null);
        }
        if (await computer.openFirewall(port, place) !== 'done') return { to: '/firewall-closed' };
        await remember(port);
        return context.mode === 'app' ? { to: '/' } : openHere(context, context.repaired === null);
      });
      return { to: '/working' };
    },
  },
  '/firewall-closed': { get: async (context) => (context.place.isInstalled ? firewallByHandPage(context, await portForOthers(context)) : { to: '/' }) },
  '/finish': { post: (context) => (context.mode === 'app' ? { to: '/' } : finish(context)) },
};
function finish(context: Context): { to: string } {
  context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context, context.repaired === null));
  return { to: '/working' };
}
