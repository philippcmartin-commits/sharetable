import { existsSync } from 'node:fs';
import { phrase, t } from '../../../shared/src/language/speech.ts';
import type { KnownServer } from '../app/known.ts';
import { alone, stop } from '../install.ts';
import { reachServer } from '../join/find.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import { lackOf } from '../tables.ts';
import type { Context, Page, Routes } from './context.ts';
import { atOneLook, stateText } from './glance.ts';
import { isUnfinished, openHere } from './local.ts';
import { lostNote } from './lost.ts';
import { browserChoice } from './opened.ts';
import { button, buttons, choice, form, goTo, note, problemNote, say, soft, toCopy } from './parts.ts';
import { NotConnected } from './reasons.ts';
import { publicChoice } from './public.ts';
import { canRemove } from './removal.ts';
import { offerReport } from './report.ts';
import { switches } from './switches.ts';

/** It was installed, but it can't run as it is. The folder of the tables may be why. */
export const chooseAgain = () => choice('computer', t('Choose another folder for your tables'), t('ShareTable is then set up anew. Nothing is deleted.'));

/** The app runs out of what would have to be repaired, so it can't do it itself. */
const howToRepair = (version: string | null): Html => soft(version === null
  ? t('Open the setup file of ShareTable again and choose “Repair”. Your tables stay as they are.')
  : t('If it doesn’t start, open the setup file of version {version} again and choose “Repair”. Your tables stay as they are.', { version }));

async function mine(context: Context): Promise<Html[]> {
  const { place, computer } = context;
  const { openPort } = place.settings;
  const state = place.isRunning ? place.state : null;
  const isRunning = state?.phase === 'running';
  const lack = isRunning ? null : lackOf(place);
  const isNew = isRunning && await isUnfinished(context);
  const door = state?.door ?? null;
  const link = door?.link ?? null;
  return [
    h('h2', {}, t('The ShareTable on this computer')),
    h('div', { class: 'card' },
      h('p', { class: isRunning ? 'state on' : 'state' }, h('strong', {}, lack === null ? stateText(state) : t('It can’t start'))),
      lack === null ? null : lostNote(lack),
      state?.phase === 'waiting' && state.problem ? h('pre', { class: 'code' }, state.problem) : null,
      isRunning && isNew ? say(t('Nobody has an account yet. Make the first one, it is yours.')) : null,
      atOneLook(place, state),
      h('div', { class: 'buttons' },
        isRunning ? form('go-on', button(isNew ? t('Finish setting up') : t('Open'), { isMain: true })) : form('go-on', button(t('Start and open'), { isMain: true })),
        form('folder', button(t('Show the folder'))),
        state ? form('stop', button(t('Stop'))) : null,
        isRunning ? null : offerReport(context, 'report-home')),
      state ? soft(t('If you stop it, nobody can work with it until it is started again.')) : null,
      isRunning || lack !== null || state?.phase === 'starting' ? null : howToRepair(place.current)),
    ...(place.isUntried ? [say(t('It has never started so far.')), chooseAgain()] : []),
    choice('copies', t('Copies of your tables'), t('The last backups and snapshots: when, where, and whether they are good.')),
    choice('troubles', t('Something isn’t right'), t('It hangs, the page stays white, others can’t get in, a password is forgotten: what helps, and a button for it.')),
    ...(!isRunning || isNew ? [] : [h('h2', {}, t('Others')), ...(link !== null
      ? [toCopy('join', t('The link that brings other computers here'), link), soft(t('Give it to people who have an account. For somebody new, invite them in ShareTable: that makes a link of their own.'))]
      : [say(door === null ? t('Only this computer can open it now.') : t('It is open for others, but nobody would get through right now. The page “Network” in ShareTable says why.')),
        form('others', buttons(button(t('Let others in'))))]), publicChoice(context)]),
    ...(isRunning && link !== null && typeof door?.port === 'number' && openPort !== door.port && computer.firewall !== 'none'
      ? [note('warning', say(t('The firewall of this computer may still keep others out.')), h('p', {}, goTo(computer.firewall === 'asks' ? 'firewall' : 'firewall-closed', t('Change that'))))] : []),
    ...await switches(context),
    h('details', {}, h('summary', {}, t('How to get a newer version')), say(t('Download the newer setup file and open it. It sees that ShareTable is here, copies your tables first, and puts the new version in place.'))),
  ];
}
const others = (servers: readonly KnownServer[]): Html[] => (servers.length === 0 ? [] : [
  h('h2', {}, t('ShareTables of others')),
  ...servers.map(({ origin }) => h('div', { class: 'card' }, h('h3', {}, new URL(origin).host),
    h('div', { class: 'buttons' }, 
      form('open', h('input', { type: 'hidden', name: 'origin', value: origin }), button(t('Open'), { isMain: true })),
      goTo(`forget?origin=${encodeURIComponent(origin)}`, t('Remove'))))),
]);

/** `refused`: what somebody has just tried here and the computer didn't let happen. */
export async function homePage(context: Context, refused?: { what: string; why: string }): Promise<Page> {
  const { place, known } = context;
  return { title: 'ShareTable', body: [
    ...(refused ? [problemNote(refused.what), h('pre', { class: 'card code' }, refused.why)] : []),
    ...(place.isInstalled ? await mine(context) : place.hasLostRecords ? [
      h('h2', {}, t('The ShareTable on this computer')),
      h('div', { class: 'card' }, say(t('It can’t run, because a part of it is missing.')), howToRepair(null)),
    ] : []),
    ...others(known.servers),
    h('h2', {}, t('More')),
    choice('connect', place.isInstalled || known.servers.length > 0 ? t('Connect to another one') : t('Connect to one that exists'), t('Somebody else runs it, and you have a link from them.')),
    ...(place.isThere ? [] : [choice('computer', t('Create a new ShareTable'), t('It will run on this computer, and your tables stay here. You decide whether others can join.'))]),
    await browserChoice(context),
    ...(canRemove(context) ? [choice('remove', t('Remove ShareTable from this computer'), t('Your tables and files stay.'))] : []),
  ] };
}

function forgetPage({ known, computer }: Context, origin: string | null): Page | { to: string } {
  const server = known.servers.find((one) => one.origin === origin);
  if (!server) return { to: '/home' };
  return { title: t('Remove {name} from this list?', { name: new URL(server.origin).host }), body: [
    say(t('Nothing is deleted there. To come back you need a link again.')),
    server.authority === null ? null : say(computer.firewall === 'byHand'
      ? t('If you no longer want to trust its certificate, remove it in the settings of your browser as well.')
      : t('This computer then no longer trusts its certificate. It may ask you about that.')),
    form('forget', h('input', { type: 'hidden', name: 'origin', value: server.origin }), buttons(button(t('Remove'), { isMain: true }), goTo('home', t('Back')))),
  ].filter((part) => part !== null) };
}

const stillTrustedPage = (): Page => ({ title: t('Nothing was removed'), body: [
  say(t('The certificate is still installed, because “No” was chosen or this computer doesn’t allow it. So this ShareTable stays in the list.')),
  buttons(goTo('home', t('Back'), true)),
] });

export const homeRoutes: Routes = {
  '/still-trusted': { get: stillTrustedPage },
  '/home': { get: (context) => homePage(context) },
  '/go-on': { post: (context) => {
    if (!context.place.isInstalled) return { to: '/home' };
    context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context));
    return { to: '/working' };
  } },
  '/others': { post: (context) => {
    if (!context.place.isInstalled) return { to: '/home' };
    context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context, false, '/first-steps?for=others'));
    return { to: '/working' };
  } },
  '/stop': { post: ({ place, work }) => {
    if (!place.isInstalled) return { to: '/home' };
    work.start(phrase('Stopping ShareTable'), phrase('It finishes what it is doing first.'), async () => { await alone(place, () => stop(place)); return { to: '/home' }; });
    return { to: '/working' };
  } },
  '/folder': { post: ({ place, computer }) => {
    if (place.isInstalled && existsSync(place.settings.data)) computer.showFolder(place.settings.data);
    return { to: '/home' };
  } },
  '/open': { post: ({ known, work, opening, find }, { form: given }) => {
    const server = known.servers.find((one) => one.origin === given.get('origin'));
    if (!server) return { to: '/home' };
    work.start(phrase('Opening ShareTable'), phrase('Looking whether it can be reached.'), () => opening.open({ isHere: false, address: async () => {
      const reached = await reachServer(server, find);
      if (typeof reached === 'string') throw new NotConnected(reached, 'home');
      return reached.origin;
    } }));
    return { to: '/working' };
  } },
  '/forget': {
    get: (context, { query }) => forgetPage(context, query.get('origin')),
    post: ({ known, work, computer }, { form: given }) => {
      const server = known.servers.find((one) => one.origin === given.get('origin'));
      if (!server) return { to: '/home' };
      work.start(phrase('Removing it from the list'), phrase('This takes a moment.'), async () => {
        if (server.authority !== null && await computer.distrust(server.authority) === 'refused') return { to: '/still-trusted' };
        known.remove(server.origin);
        return { to: '/home' };
      });
      return { to: '/working' };
    },
  },
};
