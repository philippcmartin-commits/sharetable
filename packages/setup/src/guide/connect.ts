import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJoinLink } from '../../../shared/src/api/joinLink.ts';
import { phrase, t } from '../../../shared/src/language/speech.ts';
import { installApp } from '../install.ts';
import { findServer } from '../join/find.ts';
import { h } from '../window/html.ts';
import type { News } from '../window/server.ts';
import { jobOf } from './context.ts';
import type { Context, Page, Routes } from './context.ts';
import { toMenu } from './local.ts';
import { button, buttons, form, goTo, note, problemNote, say, soft } from './parts.ts';
import { NotConnected } from './reasons.ts';

/** How a website hands a link over (`inApp` in `packages/shared/src/api/joinLink.ts`). */
const SCHEME = /^\s*sharetable:/i;
const LONGEST_SHOWN = 2000;

function connectPage({ link }: Context, typed = link.replace(SCHEME, '').slice(0, LONGEST_SHOWN), wrong?: string): Page {
  return { title: t('Connect to a ShareTable'), body: [
    wrong === undefined ? null : problemNote(wrong),
    say(t('Whoever runs the ShareTable gives you a link. They find it where they invite people. Copy all of it and paste it here.')),
    form('connect',
      h('label', { class: 'field', for: 'link' }, t('The link')),
      h('textarea', { id: 'link', name: 'link', class: 'code', required: true, spellcheck: 'false', autocomplete: 'off', placeholder: 'https://…/join#1.…', 'aria-describedby': wrong === undefined ? null : 'wrong' }, typed),
      buttons(button(t('Go on|to the next question'), { isMain: true }), goTo('back', t('Back')))),
  ].filter((part) => part !== null) };
}
/** Why it can't be read, as far as that can be seen. */
function whyNot(text: string): string {
  if (/\/invite#/.test(text)) return t('This link is for a browser on the computer where ShareTable runs. Ask for the link with “/join” in it.');
  if (/\/join\b/.test(text)) return t('A part of the link is missing. Copy all of it, up to the last letter.');
  return t('This is no link to a ShareTable. It begins with “https://” and has “/join#” in it. Ask the person who invited you for it.');
}

/** What the person agrees to, before anything on this computer changes. */
function trustPage({ found }: Context): Page | { to: string } {
  if (!found) return { to: '/connect' };
  const { origin, authority } = found.server;
  return { title: t('Is this the right one?'), body: [
    h('dl', {}, h('dt', {}, t('Address')), h('dd', {}, h('strong', {}, new URL(origin).host)), ...(authority ? [h('dt', {}, t('Certificate')), h('dd', {}, authority.name)] : [])),
    note('warning', say(t('Go on only if you know who gave you this link. Whoever runs this ShareTable can read everything you write into it.'))),
    ...(authority ? [
      say(t('So that your browser can be sure to talk to the right computer, ShareTable installs its certificate for your account on this computer. The one in your link was compared, and it is the same.')),
      say(process.platform === 'win32' ? t('Windows now shows a warning and asks whether you want to install it. Choose “Yes”.') : t('Your computer may ask for the password of your account.')),
      soft(t('The certificate counts only for this one computer and for addresses in private networks, never for websites.')),
    ] : []),
    form('trust', buttons(button(t('Connect|to a server'), { isMain: true }), goTo('back', t('Back')))),
  ] };
}
/** For systems where every browser has a list of its own. */
const certificateFile = ({ wanted }: Context): string => join(wanted.downloads, 'ShareTable certificate.crt');
function byHandPage(context: Context): Page | { to: string } {
  if (!context.found) return { to: '/connect' };
  return { title: t('One step by hand'), body: [
    say(t('On Linux every browser has a list of its own, so please do this once in the one you use. The certificate is here:')),
    h('p', { class: 'card code' }, certificateFile(context)),
    h('h2', {}, 'Chrome, Chromium, Edge'), // no text
    say(t('Settings, “Privacy and security”, “Security”, “Manage certificates”, then “Authorities” or “Installed by you”, and “Import”. Choose the file, and tick only the box for websites.')),
    h('h2', {}, 'Firefox'), // no text
    say(t('Settings, “Privacy & Security”, “View certificates”, then “Authorities” and “Import”. Choose the file, and tick only the box for websites.')),
    form('open-found', buttons(button(t('Done, open it'), { isMain: true }))),
  ] };
}
const refusedPage = (): Page => ({ title: t('Not connected yet'), body: [
  say(t('The certificate was not installed. Either “No” was chosen, or whoever looks after this computer doesn’t allow it. Without it your browser would warn you, and rightly.')),
  h('h2', {}, t('What you can do')),
  say(t('Try again and choose “Yes”. If Windows doesn’t ask at all, show this window to whoever looks after this computer.')),
  buttons(goTo('trust', t('Try again'), true)),
] });

/** Kept, and opened: the invite is only now handed on, behind "#" and to the server whose certificate was checked. */
function connected({ known, opening }: Context, found: NonNullable<Context['found']>): Promise<News> {
  const { server: { origin, others, authority }, invite } = found;
  known.add({ origin, others, authority: authority?.pem ?? null });
  return opening.open({ isHere: false, address: () => (invite === null ? origin : `${origin}/invite#${invite}`) });
}
/** `found` is what the person said yes to. Whoever goes back while Windows still asks has `context.found` emptied, but the certificate gets installed all the same. */
async function connect(context: Context, found: NonNullable<Context['found']>): Promise<News> {
  await installApp(jobOf(context));
  await toMenu(context);
  const { authority } = found.server;
  if (authority === null) return connected(context, found);
  const done = await context.computer.trust(authority.pem);
  if (done === 'done') return connected(context, found);
  context.found = found;
  if (done === 'refused') return { to: '/not-trusted' };
  mkdirSync(context.wanted.downloads, { recursive: true });
  writeFileSync(certificateFile(context), authority.pem);
  return { to: '/by-hand' };
}

export const connectRoutes: Routes = {
  // The link that a website handed over is dropped with it.
  '/back': { get: (context) => { context.link = ''; context.found = null; return { to: '/' }; } },
  '/connect': {
    get: (context) => connectPage(context),
    post: (context, { form: given }) => {
      const typed = given.get('link') ?? '';
      const link = readJoinLink(typed.replace(SCHEME, ''));
      if (!link) return connectPage(context, typed, whyNot(typed));
      context.link = '';
      context.found = null;
      context.work.start(phrase('Looking for this ShareTable'), phrase('This takes a moment.'), async () => {
        const server = await findServer(link, context.find);
        if (typeof server === 'string') throw new NotConnected(server);
        context.found = { server, invite: link.invite };
        return { to: '/trust' };
      });
      return { to: '/working' };
    },
  },
  '/trust': {
    get: (context) => trustPage(context),
    post: (context) => {
      const { found } = context;
      if (!found) return { to: '/connect' };
      const asks = found.server.authority !== null && process.platform === 'win32';
      context.work.start(phrase('Connecting'), asks
        ? phrase('Windows asks you now. The question may be behind this window: look at the bar at the bottom of the screen.')
        : phrase('This takes a moment.'), () => connect(context, found));
      return { to: '/working' };
    },
  },
  '/not-trusted': { get: ({ found }) => (found ? refusedPage() : { to: '/connect' }) },
  '/by-hand': { get: (context) => byHandPage(context) },
  '/open-found': { post: (context) => {
    const { found, work } = context;
    if (!found) return { to: '/connect' };
    work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => connected(context, found));
    return { to: '/working' };
  } },
};
