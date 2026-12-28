import { setTimeout as pause } from 'node:timers/promises';
import { userInfo } from 'node:os';
import { t } from '../../../shared/src/language/speech.ts';
import { alone, installedElsewhere, startAndWait } from '../install.ts';
import { messageOf } from '../refusal.ts';
import type { System } from '../systems/system.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Context, Page, Routes } from './context.ts';
import { homePage } from './home.ts';
import { foreignText, isForeign, startsByItself } from './local.ts';
import { button, buttons, checkbox, form, goTo, say, soft, toCopy } from './parts.ts';

/** Longer than a server needs to end when nobody uses it, and than two looks of what keeps it running. */
const CHECK_MS = 800;

/** In the setup. Both are on unless somebody takes them away. */
export function wishes({ computer, use, wishes: { autostart, desktop } }: Context): (Html | null)[] {
  return [
    checkbox('autostart', autostart, t('Start ShareTable when I sign in to this computer'), t('Only the server starts, without a window. Without this, nobody can work with it until you start it yourself.')),
    computer.desktop === 'icon' ? checkbox('desktop', desktop, t('Put ShareTable on the desktop'), t('It shows whether everything is all right, and helps if something isn’t. You find the same in the menu of this computer.'))
      : soft(t('When it is installed, you find ShareTable in the folder “Applications” of your account. Pull it into the Dock if you want it there.')),
    use === 'always' || use === 'public' ? soft(t('It starts when somebody signs in, not already when the computer is switched on. After installing, the app says what helps.')) : null,
  ];
}

const theSwitch = (action: string, isOn: boolean, words: string, ...meaning: (Html | string)[]): Html => h('div', { class: 'card' },
  form(action, h('button', { type: 'submit', class: 'switch', role: 'switch', 'aria-checked': isOn ? 'true' : 'false', name: 'on', value: isOn ? 'no' : 'yes', 'aria-describedby': `${action}-means` },
    h('span', {}, words), h('span', { class: 'track', 'aria-hidden': 'true' }))),
  h('p', { class: 'soft', id: `${action}-means` }, meaning));

/** In the app. They show how it is, asked at the computer each time, and not what somebody has chosen once. */
export async function switches(context: Context): Promise<Html[]> {
  const { computer, place } = context;
  const starts = startsByItself(context);
  return [
    h('h2', {}, t('On this computer')),
    isForeign(context) ? h('div', { class: 'card' }, h('h3', {}, t('Start when I sign in')), say(foreignText()), soft(t('Open ShareTable yourself each time, or ask whoever looks after this computer.')))
      : theSwitch('autostart', starts, t('Start when I sign in'),
      starts ? t('If you switch this off, nobody can work with ShareTable after the next start of this computer until somebody starts it here. Automations and backups wait, too.')
        : t('It is off: after the next start of this computer nobody can work with ShareTable until somebody starts it here. Automations and backups wait, too.'),
      ' ', h('a', { href: 'always-on' }, t('Is this computer always on?'))),
    computer.desktop === 'icon'
      ? theSwitch('desktop', await computer.hasDesktopIcon(place), t('ShareTable on the desktop'), t('It opens this window, the same as in the menu.'))
      : h('div', { class: 'card' }, h('h3', {}, t('ShareTable in the Dock')), soft(t('Only you can put it there: open its folder and pull it into the Dock.')), form('desktop', buttons(button(t('Show me the app'))))),
  ];
}

/** null: it is as somebody wished. Otherwise why not. */
async function setAutostart(context: Context, isWished: boolean): Promise<string | null> {
  const { place, system } = context;
  const { name } = place.settings;
  const isOn = (): boolean => system.startsItself(name, place.command) === 'on';
  if (isOn() === isWished) return null;
  const isRunning = place.isRunning;
  try {
    const other = isWished ? installedElsewhere({ place, system }, name) : null;
    if (other !== null) return t('Another ShareTable is started under the same name: {folder}', { folder: other });
    if (isForeign(context)) return foreignText();
    if (isWished) system.register(name, place.command); else system.switchOff(name);
  } catch (error) { return messageOf(error); }
  if (isOn() !== isWished) return t('It said yes, but nothing has changed.');
  // Windows doesn't say anywhere what happens to a task that runs while it is changed. Nobody shall be thrown out by this.
  if (isRunning) { await pause(CHECK_MS); if (!place.isRunning) await startAndWait({ place, system }); }
  return null;
}
async function setDesktop({ place, computer, known }: Context, isWished: boolean): Promise<string | null> {
  try {
    if (computer.desktop === 'dock') { await computer.addToDesktop(place); return null; }
    if (isWished) await computer.addToDesktop(place); else await computer.removeFromDesktop(place);
    known.desktop = isWished;
    return await computer.hasDesktopIcon(place) === isWished ? null : t('It said yes, but nothing has changed.');
  } catch (error) { return messageOf(error); }
}
const switched = (set: (context: Context, isWished: boolean) => Promise<string | null>, refused: () => string): NonNullable<Routes[`/${string}`]> => ({ post: async (context, { form: given }) => {
  const wish = given.get('on');
  if (!context.place.isInstalled || (wish === null && context.computer.desktop === 'icon')) return { to: '/home' };
  const reason = await alone(context.place, () => set(context, wish === 'yes')).catch(messageOf);
  return reason === null ? { to: '/home' } : homePage(context, { what: refused(), why: reason });
} });

const HELPS: Readonly<Record<System['kind'], (name: string) => (Html | null)[]>> = {
  windows: (name) => [
    say(t('Sign in once after each start, then lock the screen with the Windows key and L. ShareTable goes on behind it.')),
    say(t('Whoever looks after this computer can also let it start before anybody signs in. That needs an administrator: in the Task Scheduler of Windows, the task is called “{name}”.', { name })),
  ],
  mac: () => [
    say(t('Sign in once after each start, then lock the screen. ShareTable goes on behind it.')),
    say(t('A Mac can also sign in by itself: System Settings, “Users & Groups”. Then everybody who switches it on is in your account. It doesn’t work together with FileVault.')),
  ],
  linux: () => [
    say(t('Type this once in a terminal. From then on ShareTable runs from the moment the computer is on, also while nobody is signed in. Some computers ask for an administrator.')),
    toCopy('linger', t('For the terminal'), `loginctl enable-linger ${userInfo().username}`), // no text
  ],
};
const alwaysOnPage = ({ system, place }: Context): Page => ({ title: t('If this computer is always on'), body: [
  say(t('ShareTable starts when somebody signs in to this account, not already when the computer is switched on. After a start at night, for example for an update, it waits for that.')),
  h('h2', {}, t('What helps')),
  ...HELPS[system.kind](place.settings.name).filter((part) => part !== null),
  buttons(goTo('home', t('Back'), true)),
] });

export const switchRoutes: Routes = {
  '/autostart': switched(setAutostart, () => t('This computer didn’t allow the change. It is as before.')),
  '/desktop': switched(setDesktop, () => t('That didn’t work with the desktop.')),
  '/always-on': { get: (context) => (context.place.isInstalled ? alwaysOnPage(context) : { to: '/home' }) },
};
