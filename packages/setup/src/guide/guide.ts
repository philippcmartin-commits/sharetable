import { ENGLISH, speakAs, spoken, t } from '../../../shared/src/language/speech.ts';
import { isLanguage, languageAmong, localeFor } from '../../../shared/src/language/languages.ts';
import type { Language } from '../../../shared/src/language/languages.ts';
import { WORDS } from '../../../words/src/setup.ts';
import { h } from '../window/html.ts';
import { PageServer } from '../window/server.ts';
import type { Asked, News, Pages, Told } from '../window/server.ts';
import { connectRoutes } from './connect.ts';
import type { Answer, Context, Routes, Setting } from './context.ts';
import { copiesRoutes } from './copies.ts';
import { createRoutes } from './create.ts';
import { framed } from './frame.ts';
import { homeRoutes } from './home.ts';
import { pageRoutes } from './inToastable.ts';
import { keptOutRoutes } from './keptOut.ts';
import { lostRoutes } from './lost.ts';
import { openedRoutes } from './opened.ts';
import { Opening } from './opening.ts';
import { soft } from './parts.ts';
import { problemPage } from './reasons.ts';
import { publicRoutes } from './public.ts';
import { removalRoutes } from './removal.ts';
import { rentedRoutes } from './rented.ts';
import { repairRoutes } from './repair.ts';
import { offerReport, reportRoutes } from './report.ts';
import { startRoutes } from './start.ts';
import { switchRoutes } from './switches.ts';
import { troubleRoutes } from './troubles.ts';
import { Work } from './work.ts';

const ROUTES: Routes = {
  ...startRoutes, ...createRoutes, ...connectRoutes, ...homeRoutes, ...copiesRoutes, ...switchRoutes, ...troubleRoutes, ...keptOutRoutes, ...pageRoutes, ...publicRoutes,
  ...openedRoutes, ...repairRoutes, ...lostRoutes, ...removalRoutes, ...reportRoutes, ...rentedRoutes,
  '/working': { get: ({ work }) => (!work.isBusy && !work.news ? { to: '/' } : {
    title: spoken(work.title), hears: 'waiting',
    body: [h('div', { class: 'bar', 'aria-hidden': 'true' }), h('p', { id: 'status', role: 'status' }, spoken(work.line)), soft(t('Please leave this window open.'))],
  }) },
  '/problem': { get: (context) => (context.work.problem === null ? { to: '/' } : problemPage(context.work.problem, offerReport(context))) },
};

/** The pages of the setup and of the app in one window. */
export class Guide implements Pages {
  readonly context: Context;
  /** Nothing comes after the page that was shown last. */ isOver = false;
  #language: Language | null = null;
  #server: PageServer | null = null;

  constructor(setting: Setting, link = '') {
    const served = (): PageServer => { if (!this.#server) throw new Error('Nobody serves these pages yet'); return this.#server; };
    this.context = {
      ...setting, link, use: setting.known.use, wishes: { autostart: setting.wanted.autostart, desktop: true }, found: null, troubles: new Set(), repaired: null, notPublic: null, leaving: null,
      work: new Work((news) => { this.#server?.tell(news); }), opening: new Opening(setting, served),
    };
    this.#language = setting.known.language;
  }
  /** Serves the pages. Whoever calls this opens a window with the address. */
  async open(options?: Parameters<typeof PageServer.start>[1]): Promise<PageServer> {
    return this.#server = await PageServer.start(this, options);
  }

  get isBusy(): boolean { return this.context.work.isBusy; }
  newsFor(page: string): News | null { return page === 'waiting' ? this.context.work.news : this.context.opening.newsFor(page); }

  async answer(asked: Asked): Promise<Told | null> {
    const chosen = asked.query.get('language');
    if (isLanguage(chosen)) { this.#language = this.context.known.language = chosen; this.#speak(asked); return { to: asked.path }; }
    this.#speak(asked);
    const route = Object.hasOwn(ROUTES, asked.path) ? ROUTES[asked.path as `/${string}`] : undefined;
    const answer: Answer = await (asked.method === 'POST' ? route?.post : route?.get)?.(this.context, asked) ?? null;
    if (!answer) return null;
    if ('isLast' in answer) this.isOver = true;
    return 'to' in answer ? answer : { page: framed(answer, asked.path.slice(1), this.#language ?? 'en') };
  }
  /** One window, one person, one language. */
  #speak({ languages }: Asked): void {
    const language = this.#language ??= languageAmong(languages) ?? 'en';
    speakAs(() => (language === 'en' ? ENGLISH : { language, locale: localeFor(language, languages), words: WORDS[language] }));
  }
}
