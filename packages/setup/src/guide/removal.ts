import { phrase, t } from '../../../shared/src/language/speech.ts';
import { alone } from '../install.ts';
import { leaveInternet } from '../serverCommand.ts';
import { h } from '../window/html.ts';
import type { News } from '../window/server.ts';
import type { Context, Page, Routes } from './context.ts';
import { leftWords } from './public.ts';
import { button, buttons, form, goTo, say, toCopy } from './parts.ts';

/** Handed over in place of a link by Windows' list of programs (`../systems/windowsComputer.ts`). No website can send it: what they send begins with `sharetable:`. */
export const REMOVE = 'remove';
/** Only the app that is installed can remove itself. */
export const canRemove = ({ mode, place }: Context): boolean => mode === 'app' && (place.isThere || place.hasAppOnly);

function askPage({ place, known, computer }: Context): Page {
  const settings = place.isInstalled ? place.settings : null;
  const hosts = known.servers.filter(({ authority }) => authority !== null).map(({ origin }) => new URL(origin).host);
  return { title: t('Remove ShareTable from this computer?'), body: [
    ...(place.hasLostRecords ? [say(t('The program goes. Your tables and files stay where they are. ShareTable no longer knows in which folder that is.'))]
      : settings === null ? [say(t('The app goes. Nothing is deleted at the ShareTables of others that you use.'))] : [
      say(t('The program goes, and nobody can work with this ShareTable any more. Your tables and files stay where they are, in this folder:')),
      h('p', { class: 'card code' }, settings.data),
      say(t('If you install ShareTable again and choose this folder, it goes on with them.')),
      ...(place.way === null ? [] : [say(t('Its address on the internet, {address}, then leads nowhere.', { address: place.way.host }))]),
    ]),
    ...(hosts.length === 0 || computer.firewall === 'byHand' ? [] : [say(t('This computer then no longer trusts the certificates of these ShareTables. It may ask you about each one: {names}', { names: hosts.join(', ') }))]),
    ...(settings?.openPort === undefined || computer.firewall !== 'asks' ? [] : [say(t('Windows asks for an administrator, to close the firewall again.'))]),
    ...(computer.desktop === 'dock' ? [say(t('If you have put ShareTable into the Dock, pull it out there yourself.'))] : []),
    form(REMOVE, buttons(button(t('Remove ShareTable'), { isMain: true }), goTo('home', t('Back')))),
  ] };
}
function lastPage({ leaving }: Context): Page | { to: string } {
  if (!leaving) return { to: '/home' };
  const { data, commands, isInBrowsers, tunnel } = leaving;
  return { title: t('ShareTable is being removed'), isLast: true, body: [
    say(t('It is gone in a few seconds. You can close this window.')),
    ...(data === null ? [] : [say(t('Your tables and files are still in this folder:')), h('p', { class: 'card code' }, data)]),
    tunnel === null ? null : say(leftWords(tunnel.host, tunnel.name)),
    ...(commands.length === 0 ? [] : [say(t('Some things couldn’t be taken back from here. Whoever looks after this computer can do it with this:')), toCopy('command', t('Commands'), commands.join('\n'))]),
    isInBrowsers ? say(t('Your browser still trusts the certificates that you installed by hand. Remove them in its settings.')) : null,
  ].filter((part) => part !== null) };
}

/** Everything that a person is asked about. The files go when this window is closed, because the program runs out of them. */
async function leave(context: Context): Promise<News> {
  const { place, computer, known } = context;
  const commands: string[] = [];
  let isInBrowsers = false;
  const settings = place.isInstalled ? place.settings : null;
  const tunnel = place.way;
  // The tables stay, and a ShareTable that uses them later shall not think that it is on the internet. It isn't, even if this fails.
  await leaveInternet(context).catch(() => {});
  if (settings?.openPort !== undefined) {
    const { openPort, ...rest } = settings;
    if (await computer.closeFirewall(openPort, place) !== 'done') commands.push((await computer.firewallByHand(openPort)).close);
    // It was asked once, and the person has the command if it is still open.
    await alone(place, () => { place.settings = rest; return Promise.resolve(); });
  }
  for (const { origin, authority } of known.servers) {
    const done = authority === null ? 'done' : await computer.distrust(authority);
    if (done === 'done') known.remove(origin);
    else if (done === 'byHand') isInBrowsers = true;
    else if (authority !== null) commands.push(computer.distrustByHand(authority));
  }
  known.forget();
  context.leaving = { data: settings?.data ?? null, commands: commands.filter((one) => one !== ''), isInBrowsers, tunnel };
  return { to: '/removed' };
}

export const removalRoutes: Routes = {
  '/remove': {
    get: (context) => { context.link = ''; return canRemove(context) ? askPage(context) : { to: '/home' }; },
    post: (context) => {
      if (!canRemove(context)) return { to: '/home' };
      context.work.start(phrase('Removing ShareTable'), phrase('This computer may ask you something now. The question may be behind this window.'), () => leave(context));
      return { to: '/working' };
    },
  },
  '/removed': { get: lastPage },
};
