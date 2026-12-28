import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Language } from '../../../shared/src/language/languages.ts';
import { Known } from '../../src/app/known.ts';
import type { Setting } from '../../src/guide/context.ts';
import { Guide } from '../../src/guide/guide.ts';
import { Place } from '../../src/place.ts';
import type { Computer, Done } from '../../src/systems/computer.ts';
import type { BrowserName } from '../../src/window/installed.ts';
import type { PageServer } from '../../src/window/server.ts';
import { windowsComputer } from '../../src/systems/windowsComputer.ts';
import { atEnd, folder, madeUpSystem, release } from '../world.ts';

/** Everything that the computer was asked for, and what it answers. Nothing is ever done. */
export function madeUpComputer(answers: { firewall?: Done; trust?: Done; distrust?: Done; kind?: Computer['firewall']; browsers?: BrowserName[]; usual?: BrowserName | null; opens?: boolean; hasOpened?: boolean; desktop?: Computer['desktop'] | 'refused'; firewallName?: string | null } = {}): Computer & { asked: string[]; tabs: string[] } {
  const asked: string[] = [];
  /** What a browser was started with. */ const tabs: string[] = [];
  let hasIcon = false;
  const doing = (what: string, done: Done = 'done') => (): Promise<Done> => { asked.push(what); return Promise.resolve(done); };
  return {
    asked, tabs, hasOpened: () => Promise.resolve(answers.hasOpened ?? null), firewall: answers.kind ?? 'asks', firewallByHand: async (port) => ({ ...await windowsComputer().firewallByHand(port), ...(answers.firewallName === undefined ? {} : { name: answers.firewallName }) }),
    openFirewall: (port) => doing(`open ${port}`, answers.firewall)(), closeFirewall: (port) => doing(`close ${port}`, answers.firewall)(),
    trust: doing('trust', answers.trust), distrust: doing('distrust', answers.distrust),
    distrustByHand: (pem) => windowsComputer().distrustByHand(pem),
    addToMenu: () => { asked.push('menu'); return Promise.resolve(); }, removeFromMenu: () => { asked.push('no menu'); return Promise.resolve(); },
    desktop: answers.desktop === 'dock' ? 'dock' : 'icon', hasDesktopIcon: () => Promise.resolve(hasIcon),
    addToDesktop: () => { asked.push('icon'); if (answers.desktop === 'refused') return Promise.reject(new Error('The desktop is locked')); hasIcon = true; return Promise.resolve(); },
    removeFromDesktop: () => { asked.push('no icon'); hasIcon = false; return Promise.resolve(); },
    showWindow: (url) => { asked.push(`window ${url}`); }, showFolder: () => { asked.push('folder'); },
    browsers: () => answers.browsers ?? ['chrome', 'edge', 'firefox'], usualBrowser: () => Promise.resolve(answers.usual === undefined ? 'chrome' : answers.usual),
    openTab: (url, browser) => { asked.push(`tab ${browser ?? 'usual'}`); tabs.push(url); return Promise.resolve(answers.opens ?? true); },
  };
}

/** What a person sees and does, without a browser. */
export class Visitor {
  readonly guide: Guide;
  path = '/';
  page = '';
  /** Where the browser went in the end. */ gone: string | null = null;
  /** false: the browser that is started never asks for anything. */ hasBrowser = true;
  #server: PageServer | null = null;
  readonly #tabs: readonly string[];
  readonly #languages: string[];
  constructor(setting: Setting, link = '', languages: string[] = ['en']) { this.guide = new Guide(setting, link); this.#languages = languages; this.#tabs = (setting.computer as Partial<ReturnType<typeof madeUpComputer>>).tabs ?? []; }

  /** Without tags, as somebody reads it. */
  get text(): string { return this.page.replace(/^.*<main>|<\/main>.*$/gs, '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code))).replace(/\s+/g, ' ').trim(); }
  get title(): string { return /<h1>(.*?)<\/h1>/.exec(this.page)?.[1]?.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code))) ?? ''; }
  get isThere(): boolean { return this.page !== ''; }
  go(path: string): Promise<this> { return this.#ask('GET', path, {}); }
  send(path: string, form: Record<string, string> = {}): Promise<this> { return this.#ask('POST', path, form); }
  say(language: Language): Promise<this> { return this.go(`${this.path}?language=${language}`); }

  /** What a browser does with an address of the pages. */
  async browse(address = this.#tabs.at(-1) ?? ''): Promise<string | null> {
    const at = (await fetch(address, { redirect: 'manual' })).headers.get('location');
    this.guide.context.opening.look();
    return at;
  }
  async #ask(method: 'GET' | 'POST', to: string, form: Record<string, string>): Promise<this> {
    if (!this.#server) { const server = this.#server = await this.guide.open(); atEnd(() => { server.close(); }); }
    const { pathname, searchParams } = new URL(to, 'http://here/');
    const told = await this.guide.answer({ method, path: pathname, query: searchParams, form: new URLSearchParams(form), languages: this.#languages });
    this.path = pathname;
    if (told && 'to' in told) return this.#ask('GET', told.to, {});
    this.page = told?.page ?? '';
    if (pathname !== '/working' || !told) return this;
    while (this.guide.isBusy) await new Promise((done) => { setTimeout(done, 20); });
    const news = this.guide.newsFor('waiting');
    if (!news || !('to' in news)) return this;
    if (news.to === '/opened' && this.hasBrowser) this.gone = await this.browse();
    return this.#ask('GET', news.to, {});
  }
}

export function freshSetting(more: Partial<Setting> & { behaviour?: Parameters<typeof release>[1]; version?: string; port?: number } = {}) {
  const here = folder();
  const { behaviour = 'fresh', version = '1.0.0', port = 20_000 + Math.floor(Math.random() * 20_000), ...given } = more;
  const place = given.place ?? new Place(join(here, 'program'));
  const computer = madeUpComputer();
  const setting: Setting = {
    mode: 'setup', place, system: madeUpSystem(place), computer, known: new Known(join(here, 'app')), release: release(version, behaviour), doorPort: 1024, find: { answerMs: 1500 }, cloudflare: { find: () => null, run: () => Promise.resolve({ code: -1, said: '' }), certificate: '' },
    wanted: { data: join(here, 'ShareTable data'), downloads: join(here, 'downloads'), port, name: 'Test', autostart: true }, ...given,
  };
  return { here, setting, place, computer, known: setting.known, data: setting.wanted.data, files: () => readdirSync(here).sort() };
}
