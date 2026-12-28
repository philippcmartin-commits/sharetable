import { t } from '../../../shared/src/language/speech.ts';
import type { Place } from '../place.ts';
import type { Computer } from '../systems/computer.ts';
import type { System } from '../systems/system.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { Context, Page, Routes } from './context.ts';
import { publicWifi } from './create.ts';
import { toPage } from './inShareTable.ts';
import { button, buttons, form, goTo, note, say, soft, toCopy } from './parts.ts';

type Door = NonNullable<Place['state']>['door'];
function ofShareTable(isRunning: boolean, door: Door): Html[] {
  if (!isRunning) return [note('warning', say(t('ShareTable isn’t running, so nobody gets in.'))), form('go-on', buttons(button(t('Start and open'))))];
  if (!door) return [note('warning', say(t('It is only open for this computer.'))), form('others', buttons(button(t('Let others in'))))];
  if (door.link === null) return [note('warning', say(t('It is open for others, but nobody would get through right now. The page “Network” in ShareTable says why.'))), toPage('network', t('Open “Network” in ShareTable'))];
  return [
    say(t('It is open for others. Everybody needs this link on their computer once. An address with “localhost” never works for them: it always means the computer where it is typed.')),
    toCopy('join', t('The link that brings other computers here'), door.link),
  ];
}
/** What each system knows about its firewall. No system is changed here. */
async function ofFirewall(kind: System['kind'], computer: Pick<Computer, 'hasOpened' | 'firewallByHand'>, port: number, openPort: number | undefined): Promise<Html[]> {
  if (kind === 'mac') {
    return [say(t('A Mac asks for each program whether it may accept connections. If “Don’t allow” was chosen: System Settings, “Network”, “Firewall”, “Options”. There “node” has to be allowed, the program that ShareTable runs with.'))];
  }
  if (kind === 'windows') {
    return await computer.hasOpened(port) ?? openPort === port
      ? [say(t('The firewall of Windows lets others in, at port {port} and in private networks.', { port: String(port) })), publicWifi()]
      : [note('warning', say(t('The firewall of this computer may still keep others out.')), h('p', {}, goTo('firewall', t('Change that')))), publicWifi()];
  }
  const { name, open } = await computer.firewallByHand(port);
  return name === null
    ? [say(t('No firewall was found that is switched on. ShareTable knows ufw and firewalld. If this computer has another one, it has to let others in at port {port}.', { port: String(port) }))]
    : [say(t('The firewall {name} is switched on. ShareTable can’t see what it lets through. If others don’t get in, an administrator types this:', { name })), toCopy('command', t('For an administrator'), open)];
}
async function keptOutPage({ place, computer, system }: Context): Promise<Page> {
  const state = place.isRunning ? place.state : null;
  const port = state?.door?.port;
  return { title: t('Others can’t get in'), body: [
    h('h2', {}, t('1. ShareTable')), ...ofShareTable(state?.phase === 'running', state?.door),
    ...(typeof port !== 'number' ? [] : [h('h2', {}, t('2. The firewall of this computer')), ...await ofFirewall(system.kind, computer, port, place.settings.openPort)]),
    h('h2', {}, typeof port === 'number' ? t('3. The network') : t('2. The network')),
    say(t('All computers have to be in the same network, for example in the same Wi-Fi. This one has to be on and not asleep.')),
    say(t('In a public Wi-Fi, in a hotel or in a network for guests, computers mostly can’t see each other. Nothing here can change that, and it protects you. Use your own network.')),
    soft(t('Somebody who is somewhere else needs an address on the internet. How that works stands in the guide “On a server” of the project.')),
    buttons(goTo('troubles', t('Back'))),
  ] };
}
export const keptOutRoutes: Routes = { '/kept-out': { get: (context) => (context.place.isInstalled ? keptOutPage(context) : { to: '/home' }) } };
