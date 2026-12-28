import { phrase, t } from '../../../shared/src/language/speech.ts';
import { closeToInternet, isReadyForInternet, leaveInternet, openToInternet, whileStopped } from '../serverCommand.ts';
import { hostFrom, isDeep } from '../tunnel/address.ts';
import type { WrongAddress } from '../tunnel/address.ts';
import { NoTunnel, makeTunnel, tunnelSettings } from '../tunnel/cloudflare.ts';
import type { State } from '../place.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import type { News } from '../window/server.ts';
import type { Context, NotPublic, Page, Routes } from './context.ts';
import { isUnfinished, openHere, portForOthers } from './local.ts';
import { button, buttons, choice, form, goTo, note, problemNote, say, soft, toCopy } from './parts.ts';

const DOWNLOADS = 'https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/';
const USUAL_NAME = 'app';
const back = ({ mode }: Context): Html => goTo(mode === 'app' ? 'home' : 'opened', t('Back'));

/** For the first page of the app. */
export function publicChoice({ place }: Context): Html {
  const { way } = place;
  if (way === null) return choice('public', t('An address on the internet'), t('People anywhere open it at an address of your own domain, such as app.example.com.'));
  return choice('public', t('On the internet at {address}', { address: way.host }), stateWords(place.isRunning ? place.state?.tunnel : undefined));
}
function stateWords(tunnel: State['tunnel']): string {
  switch (tunnel) {
    case 'connected': return t('The connection stands.');
    case 'trying': return t('The connection doesn’t stand yet. It is tried again and again.');
    case 'shut':
      return t('Nobody gets in: ShareTable isn’t open for this address any more. Somebody has changed how others get in, or another program uses its port. Take it off the internet and set it up again.');
    case undefined: return t('Nobody gets in while ShareTable isn’t running.');
  }
}

function wrongWords(wrong: WrongAddress): string {
  switch (wrong) {
    case 'domain': return t('Write your domain without anything else, for example: example.com');
    case 'empty': return t('Something has to stand in front of the domain. Otherwise ShareTable would take the place of your website.');
    case 'website': return t('“www” belongs to your website. Take another word, for example “app”.');
    case 'name': return t('In front of the domain goes one word of letters, digits and hyphens, for example “app”.');
  }
}
function whyWords({ why, host }: NotPublic): string {
  switch (why) {
    case 'secondFactor':
      return t('First everybody who manages this ShareTable needs a second factor: an authenticator app on the phone. Each one sets it up under “Your account” in ShareTable. Then try again here.');
    case 'missing': return t('The program of Cloudflare isn’t on this computer any more.');
    case 'notSignedIn': return t('Nobody has signed in at Cloudflare, or no domain was chosen there. If your domain isn’t in the list, it has to be added to Cloudflare first.');
    case 'taken': return t('{address} leads somewhere else already. Take another word in front of the domain, or remove that entry at Cloudflare first.', { address: host });
    case 'otherDomain':
      return t('Another domain than that of {address} was chosen at Cloudflare. Try again and choose the right one. Cloudflare may have kept an entry that begins with “{address}” at the other domain: remove it there.', { address: host });
    case 'other': return t('Cloudflare’s program didn’t do it. This is what it said:');
    case 'notOpened': return t('The address was made, but ShareTable couldn’t be opened for it. So it isn’t on the internet. This is what went wrong:');
  }
}

/** What Cloudflare's program can't take back. */
export const leftWords = (host: string, name?: string): string => (name === undefined
  ? t('At Cloudflare an entry for {address} is left that leads nowhere. Remove it there before you try the same word again.', { address: host })
  : t('At Cloudflare two things are left that you can delete there: the tunnel “{name}”, and the entry for {address} at your domain.', { name, address: host }));
/** There is one door for others, and the address on the internet takes it. */
function doorNow({ place }: Context): Html[] {
  const door = place.state?.door;
  if (!door) return [];
  return [say(door.port === null ? t('Now another program in front of ShareTable lets others in. The new address takes its place, and that way doesn’t come back by itself.')
    : t('Devices in your own network then use the new address too. The one they use now works again when you take ShareTable off the internet.'))];
}
/** What anybody should know before the page for signing in stands on the internet. */
const whatItMeans = (): Html => note('warning',
  say(t('Anybody on the internet then sees the page where people sign in. Inside gets only who has an account, an invite, or a link that you made.')),
  say(t('Who may see which workspace, base or interface, you decide in ShareTable, just as now.')));
const whatItNeeds = (): Html => h('details', {}, h('summary', {}, t('What this needs')), h('ul', {},
  h('li', {},
    t('A domain that is managed at Cloudflare. That costs nothing.'), ' ',
    t('If yours is somewhere else, its name servers have to be changed to those of Cloudflare first. Your website and your email hang on them, so look that every entry was copied before you change them.')),
  h('li', {}, t('This computer, switched on and online. While it is off, nobody gets in.')),
  h('li', {}, t('Cloudflare in the middle: it makes the certificate, and what people send and see passes through it. It has terms of its own, and lets no file of more than 100 MB through in its free plan.'))));

function programPage(context: Context): Page {
  const command = context.system.kind === 'windows' ? 'winget install --id Cloudflare.cloudflared' : context.system.kind === 'mac' ? 'brew install cloudflared' : null; // no text
  return { title: t('An address on the internet'), body: [
    say(t('For this ShareTable uses a free program of Cloudflare, “cloudflared”. It makes a tunnel from this computer to your address, so nothing has to be opened in your router. It isn’t on this computer yet.')),
    command === null ? null : toCopy('command', t('For the terminal'), command),
    toCopy('downloads', command === null ? t('You find it here') : t('Or download it here'), DOWNLOADS),
    whatItNeeds(),
    buttons(goTo('public', t('Look again'), true), back(context)),
  ].filter((part) => part !== null) };
}
function formPage(context: Context, given: { name?: string; domain?: string } = {}, wrong?: string): Page {
  const { notPublic } = context;
  const field = (name: 'name' | 'domain', label: string, value: string, placeholder: string): Html[] => [h('label', { class: 'field', for: name }, label),
    h('input', { type: 'text', id: name, name, value, placeholder, required: true, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': wrong === undefined ? null : 'wrong' })];
  return { title: t('An address on the internet'), body: [
    wrong === undefined ? null : problemNote(wrong),
    wrong !== undefined || notPublic === null ? null : problemNote(whyWords(notPublic)),
    wrong !== undefined || (notPublic?.why !== 'other' && notPublic?.why !== 'notOpened') ? null : h('pre', { class: 'card code' }, notPublic.said),
    wrong === undefined && notPublic?.isLeft === true ? say(leftWords(notPublic.host)) : null,
    wrong === undefined && notPublic?.why === 'secondFactor' ? form('public-account', button(t('Open “Your account”'))) : null,
    say(t('People then open ShareTable at an address of your own, from anywhere and without installing anything.')),
    form('public',
      ...field('domain', t('Your domain'), given.domain ?? '', 'example.com'),
      ...field('name', t('The word in front of it'), given.name ?? USUAL_NAME, USUAL_NAME),
      soft(t('“app” and “example.com” become app.example.com. Your website stays where it is.')),
      whatItMeans(),
      ...doorNow(context),
      h('label', { class: 'choice' }, h('input', { type: 'checkbox', name: 'yes', value: 'yes', required: true }), h('span', {}, h('strong', {}, t('Yes, ShareTable shall be on the internet')))),
      say(t('Next, Cloudflare opens in your browser. Sign in there yourself and choose your domain. Whoever works with ShareTable is disconnected for a few seconds.')),
      buttons(button(t('Set up the address'), { isMain: true }), back(context))),
    whatItNeeds(),
  ].filter((part) => part !== null) };
}
function statusPage(context: Context): Page {
  const { place } = context;
  const { way } = place;
  const tunnel = place.isRunning ? place.state?.tunnel : undefined;
  const address = `https://${way?.host ?? ''}`;
  return { title: t('On the internet at {address}', { address: way?.host ?? '' }), body: [
    h('p', { class: tunnel === 'connected' ? 'state on' : 'state', role: 'status' }, h('strong', {}, stateWords(tunnel))),
    toCopy('address', t('The address for everybody'), address),
    soft(t('A new address can take some minutes until it works everywhere. Try it on a phone without Wi-Fi.')),
    isDeep(way?.host ?? '') ? say(t('There are two words in front of your domain. The free certificate of Cloudflare covers only one, so browsers may warn. Then set it up again with one word.')) : null,
    say(t('Invite people in ShareTable, at a workspace, a base or an interface. Their links lead to this address from now on.')),
    whatItMeans(),
    buttons(goTo('public', t('Look again'), true), form('public-off', button(t('Take it off the internet'))), back(context)),
  ].filter((part) => part !== null) };
}
const overPage = (context: Context, { name, host, isNetworkBack }: { name: string; host: string; isNetworkBack: boolean }): Page => ({ title: t('It is off the internet'), body: [
  say(isNetworkBack ? t('Nobody gets in from outside any more. Devices in your own network open ShareTable as they did before.') : t('Nobody gets in from outside any more. Only this computer can open ShareTable now.')),
  say(leftWords(host, name)),
  buttons(back(context)),
] });

/** Somebody who manages this ShareTable has no second factor. */
class NotReady extends Error {}

async function goPublic(context: Context, host: string, say: (line: ReturnType<typeof phrase>) => void): Promise<News> {
  const { place, system, cloudflare } = context;
  context.notPublic = null;
  let isLeft = false;
  const refuse = (why: NotPublic['why'], said = ''): News => { context.notPublic = { why, host, said, isLeft }; return { to: '/public' }; };
  // Before anybody signs in anywhere for nothing.
  if (!await whileStopped({ place, system }, () => isReadyForInternet(place))) return refuse('secondFactor');
  const port = await portForOthers(context);
  try {
    await makeTunnel(cloudflare, place, host, {
      say: (step) => { say(step === 'signIn'
        ? phrase('Cloudflare has opened in your browser. Sign in there and choose your domain. This page goes on by itself then.') : phrase('Making the tunnel and the address.')); },
      use: (made) => { say(phrase('ShareTable starts again with its new address.')); return openFor(context, { host, port, ...made }); },
      onUndone: () => { isLeft = true; },
    });
  } catch (error) {
    if (error instanceof NoTunnel) return refuse(error.why, error.message);
    // While somebody signed in at Cloudflare, things may have changed here.
    if (error instanceof NotReady) return refuse('secondFactor');
    if (isLeft) return refuse('notOpened', error instanceof Error ? error.message : String(error));
    throw error;
  }
  return { to: '/public' };
}
/** The door and the tunnel, or neither. */
async function openFor({ place, system }: Context, way: NonNullable<Context['place']['way']>): Promise<void> {
  let isDoorOpen = false;
  try {
    await whileStopped({ place, system }, async () => {
      if (!await openToInternet(place, way.host, way.port)) throw new NotReady();
      isDoorOpen = true;
      place.openWay(way, tunnelSettings({ id: way.id, host: way.host, port: way.port, key: place.tunnelKey }));
    });
  } catch (error) {
    place.closeWay();
    // What went wrong first is what the person has to hear.
    if (isDoorOpen) await whileStopped({ place, system }, () => closeToInternet(place)).catch(() => {});
    throw error;
  }
}

export const publicRoutes: Routes = {
  '/public': {
    get: async (context) => {
      const { place, cloudflare } = context;
      if (!place.isInstalled) return { to: '/' };
      if (place.way !== null) return statusPage(context);
      if (await isUnfinished(context)) return { title: t('An address on the internet'), body: [
        say(t('First make your account in ShareTable. It is the one that manages everything.')),
        form('go-on', buttons(button(t('Finish setting up'), { isMain: true }), back(context))),
      ] };
      return cloudflare.find() === null ? programPage(context) : formPage(context);
    },
    post: async (context, { form: given }) => {
      const { place, work } = context;
      if (!place.isInstalled || place.way !== null || await isUnfinished(context)) return { to: '/public' };
      const typed = { name: given.get('name') ?? '', domain: given.get('domain') ?? '' };
      const found = hostFrom(typed.name, typed.domain);
      if ('wrong' in found) return formPage(context, typed, wrongWords(found.wrong));
      if (given.get('yes') !== 'yes') return formPage(context, typed, t('Say yes first that ShareTable shall be on the internet.'));
      work.start(phrase('Setting up the address'), phrase('Looking whether everybody who manages ShareTable has a second factor.'), (next) => goPublic(context, found.host, next));
      return { to: '/working' };
    },
  },
  '/public-account': { post: (context) => {
    if (!context.place.isInstalled) return { to: '/' };
    context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context, false, '/account'));
    return { to: '/working' };
  } },
  '/public-off': { post: (context) => {
    const { place, system, work } = context;
    if (!place.isInstalled || place.way === null) return { to: '/public' };
    work.start(phrase('Taking it off the internet'), phrase('This takes a moment.'), async () => {
      const left = await leaveInternet({ place, system });
      return { to: left === null ? '/public' : `/public-over?${new URLSearchParams({ name: left.name, host: left.host, network: left.isNetworkBack ? 'yes' : 'no' }).toString()}` };
    });
    return { to: '/working' };
  } },
  '/public-over': { get: (context, { query }) => overPage(context, { name: query.get('name') ?? '', host: query.get('host') ?? '', isNetworkBack: query.get('network') === 'yes' }) },
};
