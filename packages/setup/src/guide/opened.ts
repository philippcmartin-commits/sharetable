import { phrase, t } from '../../../shared/src/language/speech.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import { BROWSERS, isBrowser } from '../window/installed.ts';
import type { BrowserName } from '../window/installed.ts';
import type { Context, Page, Routes } from './context.ts';
import { pageName } from './opening.ts';
import type { Shown } from './opening.ts';
import { answer, button, buttons, choice, form, goTo, note, problemNote, say, soft, toCopy } from './parts.ts';

const USUAL = 'usual';
const usualWords = (): string => (process.platform === 'win32' ? t('The one that Windows uses') : t('The one that this computer uses'));
/** Nothing else was ever tried. Said where somebody looks for a reason or chooses, not each time. */
const notTried = (name: BrowserName | null): Html | null => (name === null || name === 'chrome' || name === 'edge' ? null
  : soft(t('ShareTable was tried in Chrome and Edge. If something looks wrong in {browser}, take one of them.', { browser: BROWSERS[name] })));

export const cookiesHelp = (address: string): Html =>
  say(t('ShareTable needs one to keep you signed in. In the settings of the browser, look for “cookies” and allow this address: {address}', { address }));
/** The other ways, for whoever doesn't see ShareTable. */
function helpParts({ computer }: Context, { stage, name, hasCome, origin, copy }: Shown): (Html | null)[] {
  const others = computer.browsers().filter((one) => one !== name);
  return [
    others.length === 0 ? null : say(t('Take another browser. Your tables are the same in each one.')),
    others.length === 0 ? null : form('open-again', h('div', { class: 'buttons' }, others.map((one, index) =>
      button(t('Open in {browser}', { browser: BROWSERS[one] }), { name: 'browser', value: one, isMain: stage === 'late' && index === 0 })))),
    h('h2', {}, t('Or open it by hand')),
    copy.isOnce
      ? toCopy('address', t('Copy this and paste it into the address line of a browser. It works once, and only while this window is open.'), copy.address)
      : toCopy('address', t('Copy this and paste it into the address line of a browser.'), copy.address),
    hasCome ? h('h2', {}, t('If the browser blocks cookies')) : null,
    hasCome ? cookiesHelp(origin) : null,
    notTried(name),
  ];
}

function openedPage(context: Context): Page | { to: string } {
  const { mode, opening, use, place } = context;
  const { shown } = opening;
  if (!shown) return { to: '/' };
  const { stage, isHere, hasCome, browser, name, origin } = shown;
  const product = name === null ? null : BROWSERS[name];
  const away = mode === 'app' ? goTo('home', t('Back'), stage !== 'late') : form('done', button(t('Done|with the setup'), { isMain: stage !== 'late' }));
  const again = form('open-again', button(t('Open it again')));
  const help = (): Html => h('details', {}, h('summary', {}, t('You don’t see it?')), helpParts(context, shown));
  if (stage === 'waiting') {
    return { title: t('Opening ShareTable'), hears: pageName(stage), body: [
      h('div', { class: 'bar', 'aria-hidden': 'true' }),
      h('p', { role: 'status' }, product === null ? t('It opens in your browser. The first time this can take a moment.') : t('It opens in {browser}. The first time this can take a moment.', { browser: product })),
      help(), buttons(away),
    ] };
  }
  if (stage === 'late') {
    return { title: t('Don’t you see ShareTable?'), hears: pageName(stage), body: [
      problemNote(hasCome
        ? product === null ? t('Your browser went to ShareTable, but it hasn’t started there. The page may be white, or it says that cookies are blocked.')
          : t('{browser} went to ShareTable, but it hasn’t started there. The page may be white, or it says that cookies are blocked.', { browser: product })
        : product === null ? t('Your browser hasn’t opened so far.') : t('{browser} hasn’t opened so far.', { browser: product })),
      h('h2', {}, t('What you can do')),
      ...helpParts(context, shown).filter((part) => part !== null),
      buttons(again, away),
    ] };
  }
  const isOther = browser !== null && browser !== opening.chosen;
  return { title: isHere ? t('ShareTable is running') : t('You are connected'), hears: pageName(stage), body: [
    h('p', { role: 'status' }, product === null ? t('It has opened in your browser. Go on there.') : t('It has opened in {browser}. Go on there.', { browser: product })),
    isOther ? form('browser', h('input', { type: 'hidden', name: 'browser', value: browser }), h('input', { type: 'hidden', name: 'from', value: 'opened' }),
      button(t('Always open ShareTable with {browser}', { browser: BROWSERS[browser] }))) : null,
    toCopy('origin', t('Its address, for example for a bookmark'), origin),
    mode === 'app' ? null : say(t('Later you find ShareTable in the menu of this computer. You can close this window.')),
    mode === 'setup' && use === 'public' && place.way === null ? note('plain', h('h2', {}, t('Next: your address on the internet')),
      say(t('First make your account in the browser and set up an authenticator app there, under “Your account”. Then come back to this window.')), h('p', {}, goTo('public', t('Go on with the address'), true))) : null,
    help(), buttons(away, again),
  ].filter((part) => part !== null) };
}
const donePage = (): Page => ({ title: t('You can close this window'), isClosed: true, body: say(t('ShareTable goes on without it.')) });

async function browserPage({ computer, opening }: Context): Promise<Page> {
  const usual = await computer.usualBrowser();
  return { title: t('Open ShareTable with'), body: [
    say(t('This is only about ShareTable. Your computer goes on using its own browser for everything else.')),
    form('browser',
      h('fieldset', {}, h('legend', { class: 'unseen' }, t('Open ShareTable with')),
        answer('browser', USUAL, opening.chosen === null, usualWords(), usual === null ? null : t('At the moment {browser}', { browser: BROWSERS[usual] })),
        computer.browsers().map((one) => answer('browser', one, one === opening.chosen, BROWSERS[one]))),
      buttons(button(t('Save'), { isMain: true }), goTo('home', t('Back')))),
    notTried(opening.chosen ?? usual),
  ].filter((part) => part !== null) };
}
/** For the first page of the app. */
export async function browserChoice({ computer, opening }: Context): Promise<Html> {
  const name = opening.chosen ?? await computer.usualBrowser();
  return choice('browser', t('Open ShareTable with'), opening.chosen === null ? name === null ? usualWords() : t('The one that this computer uses for websites: {browser}', { browser: BROWSERS[name] }) : BROWSERS[opening.chosen]);
}

export const openedRoutes: Routes = {
  '/opened': { get: openedPage },
  '/open-again': { post: ({ work, opening, computer }, { form: given }) => {
    const asked = given.get('browser');
    const browser = isBrowser(asked) && computer.browsers().includes(asked) ? asked : undefined;
    if (!opening.shown) return { to: '/' };
    work.start(phrase('Opening ShareTable'), phrase('This takes a moment.'), async () => await opening.again(browser) ?? { to: '/' });
    return { to: '/working' };
  } },
  '/browser': {
    get: browserPage,
    post: ({ known, computer }, { form: given }) => {
      const asked = given.get('browser');
      if (asked === USUAL) known.browser = null; else if (isBrowser(asked) && computer.browsers().includes(asked)) known.browser = asked;
      return { to: given.get('from') === 'opened' ? '/opened' : '/home' };
    },
  },
  '/done': { get: donePage, post: () => ({ to: '/done' }) },
};
