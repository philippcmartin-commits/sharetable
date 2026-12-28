import { phrase, t } from '../../../shared/src/language/speech.ts';
import { codeForNewPassword, isAddress, restart, whileStopped } from '../serverCommand.ts';
import { lackOf } from '../tables.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import { BROWSERS, isBrowser } from '../window/installed.ts';
import type { Context, Page, Routes } from './context.ts';
import { toPage } from './inShareTable.ts';
import { foreignText, isForeign, openHere, startsByItself } from './local.ts';
import { lostTitle, lostWays, lostWords } from './lost.ts';
import { cookiesHelp } from './opened.ts';
import { button, buttons, form, goTo, note, problemNote, say, soft } from './parts.ts';
import { offerReport } from './report.ts';

/** One trouble: how it looks, what helps, and one button for it, or two if the tables themselves are lost. */
const trouble = (name: string, what: string, ...acts: Html[]): Html => h('div', { class: 'card' }, h('h2', {}, name), h('p', {}, what), acts.length === 0 ? null : h('div', { class: 'buttons' }, acts));
const disturbs = (): string => t('Everybody who works with it is disconnected for a moment. Nothing is lost.');

function troublesPage(context: Context): Page {
  const { place } = context;
  const lack = place.isRunning && place.state?.phase === 'running' ? null : lackOf(place);
  const report = offerReport(context, 'report-home');
  const version = place.current;
  return { title: t('Something isn’t right'), body: [
    lack !== null ? trouble(lostTitle(lack), lostWords(lack), ...lostWays()) : place.isRunning
      ? trouble(t('It hangs or answers slowly'), `${t('This stops ShareTable and starts it again.')} ${disturbs()}`, form('restart', button(t('Restart ShareTable'))))
      : trouble(t('It isn’t running'), t('This starts ShareTable and opens it in your browser.'), form('go-on', button(t('Start and open')))),
    trouble(t('The page stays white or doesn’t open'), t('Then it is mostly the browser. This leads to other browsers, and says what to allow for cookies.'), goTo('white-page', t('Try another way'))),
    trouble(t('Others can’t get in'), t('This looks at what lets others in: whether ShareTable is open for them, the firewall and the network.'), goTo('kept-out', t('Look why'))),
    trouble(t('Somebody forgot the password'), t('This leads to the ways to a new one. Tables and rights stay as they are.'), goTo('password', t('Get a new password'))),
    isForeign(context) ? trouble(t('It doesn’t start by itself'), `${foreignText()} ${t('Open ShareTable yourself each time, or ask whoever looks after this computer.')}`) : startsByItself(context)
      ? trouble(t('It doesn’t start by itself'), t('It is switched on, and starts as soon as somebody signs in to this account. This says what helps if the computer is always on.'), goTo('always-on', t('Is this computer always on?')))
      : trouble(t('It doesn’t start by itself'), t('It is switched off. This switches it on, from the next time you sign in to this computer.'),
        form('autostart', h('input', { type: 'hidden', name: 'on', value: 'yes' }), button(t('Switch it on')))),
    trouble(t('Something is missing or damaged'), version === null
      ? t('Open the setup file of ShareTable again and choose “Repair”. Your tables stay as they are. It is probably still in your downloads, and this shows them.')
      : t('Open the setup file of version {version} again and choose “Repair”. Your tables stay as they are. It is probably still in your downloads, and this shows them.', { version }), form('downloads', button(t('Show my downloads')))),
    report && trouble(t('Nothing of this helps'), t('This shows a report about the last errors, without names and contents. You read it first and send it with your own mail.'), report),
    h('p', {}, goTo('home', t('Back'))),
  ].filter((part) => part !== null) };
}

function whitePage({ place, computer, opening }: Context): Page {
  const url = place.isRunning ? place.state?.url : undefined;
  return { title: t('The page stays white or doesn’t open'), body: [
    ...(url === undefined ? [note('warning', say(t('ShareTable isn’t running. Each of these buttons starts it first.')))] : []),
    h('h2', {}, t('Take another browser')),
    say(t('Your tables are the same in each one.')),
    form('open-with', h('div', { class: 'buttons' }, computer.browsers().map((one) => button(t('Open in {browser}', { browser: BROWSERS[one] }), { name: 'browser', value: one })))),
    soft(t('ShareTable was tried in Chrome and Edge.'), ' ', h('a', { href: 'browser' }, t('Choose the browser for always'))),
    h('h2', {}, t('Allow cookies for ShareTable')),
    cookiesHelp(url ?? `http://localhost:${place.settings.port}`),
    soft(t('Extensions of a browser that block things can be the reason as well. Try it once in a private window: most of them are switched off there.')),
    buttons(goTo('troubles', t('Back'))),
    opening.chosen === null ? null : soft(t('At the moment it opens with {browser}.', { browser: BROWSERS[opening.chosen] })),
  ].filter((part) => part !== null) };
}

function passwordPage(wrong?: string, typed = ''): Page {
  return { title: t('A new password'), body: [
    h('h2', {}, t('If somebody else is an admin')),
    say(t('An admin who can still sign in makes a link for a new password in ShareTable: “Users and settings”, “Users”, then the person. Nobody is disconnected by that.')),
    toPage('users', t('Open “Users” in ShareTable')),
    h('h2', {}, t('If no admin can sign in')),
    say(t('Then it can be done here, because you are at the computer that ShareTable runs on. It opens a page in your browser where a new password is typed.')),
    say(disturbs()),
    wrong === undefined ? null : problemNote(wrong),
    form('password',
      h('label', { class: 'field', for: 'email' }, t('Email address of the account')),
      h('input', { type: 'text', inputmode: 'email', id: 'email', name: 'email', value: typed, required: true, maxlength: 254, spellcheck: 'false', autocomplete: 'off',
        'aria-describedby': wrong === undefined ? 'about' : 'wrong about', 'aria-invalid': wrong === undefined ? null : 'true' }),
      h('p', { class: 'soft', id: 'about' }, t('The way to the new password works for one hour. The log of ShareTable says that it was made here.')),
      buttons(button(t('Set a new password'), { isMain: true }), goTo('troubles', t('Back')))),
  ].filter((part) => part !== null) };
}
const unknown = (): string => t('No account that may sign in has this address. Look whether it is written correctly.');

export const troubleRoutes: Routes = {
  '/troubles': { get: (context) => (context.place.isInstalled ? troublesPage(context) : { to: '/home' }) },
  '/restart': { post: (context) => {
    if (!context.place.isInstalled) return { to: '/home' };
    context.work.start(phrase('Restarting ShareTable'), phrase('It finishes what it is doing first.'), async () => { await restart(context); return { to: '/home' }; });
    return { to: '/working' };
  } },
  '/white-page': { get: (context) => (context.place.isInstalled ? whitePage(context) : { to: '/home' }) },
  '/open-with': { post: (context, { form: given }) => {
    const browser = given.get('browser');
    if (!context.place.isInstalled || !isBrowser(browser) || !context.computer.browsers().includes(browser)) return { to: '/home' };
    context.work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), () => openHere(context, false, '', browser));
    return { to: '/working' };
  } },
  '/downloads': { post: ({ computer, wanted }) => { computer.showFolder(wanted.downloads); return { to: '/troubles' }; } },
  '/password': {
    get: (context) => (context.place.isInstalled ? passwordPage() : { to: '/home' }),
    post: (context, { form: given }) => {
      if (!context.place.isInstalled) return { to: '/home' };
      const email = (given.get('email') ?? '').trim();
      if (!isAddress(email)) return passwordPage(t('This is not an email address.'), email);
      context.work.start(phrase('Making the way to a new password'), phrase('ShareTable stops for a moment and starts again.'), async () => {
        const code = await whileStopped(context, () => codeForNewPassword(context.place, email));
        // The code stands behind "#", so the browser is only given an address that leads there once (`opening.ts`).
        return code === null ? { to: '/password-unknown' } : openHere(context, false, `/reset#${code}`);
      });
      return { to: '/working' };
    },
  },
  '/password-unknown': { get: (context) => (context.place.isInstalled ? passwordPage(unknown()) : { to: '/home' }) },
};
