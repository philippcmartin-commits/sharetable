import assert from 'node:assert/strict';
import type { Browser, BrowserContext, BrowserContextOptions, Locator, Page } from 'playwright-core';
import type { StartOptions } from '../../packages/server/src/app/start.ts';
import type { Demo } from './demoData.ts';
import { PEOPLE } from './demoData.ts';
import type { Client } from './client.ts';
import { GUEST } from './interfaceData.ts';

/** One way through the app that has to work, in a real browser and against a real server with invented data. */
export interface Flow {
  name: string; /** Projects in the demo base. 0: an empty server, before the first person was added. */ records: number;
  /** Measures time, so nothing else may run beside it. */ alone?: boolean;
  /** Changes who can reach the server, which the built program would really do. */ sourceOnly?: boolean;
  /** Another program that the server is told about when it starts, so only from the source. */ beside?: () => Promise<Beside>;
  run: (stage: Stage) => Promise<void>;
}
interface Beside { options: Partial<StartOptions>; stop: () => Promise<void> }
export interface Site extends Demo { url: string; setupCode: string | null; /** The data folder, for what only happens on a disk. */ data: string; ada: Client; ben: Client }
/** Runs inside the page: takes away what Safari 17.4 and browsers of its time don't have, as far as it can be taken away. */
function makeOlder(): void {
  const without = (place: object, ...names: string[]): void => { for (const name of names) Reflect.deleteProperty(place, name); };
  const all = globalThis as unknown as { Iterator?: { prototype: object }; HTMLDialogElement: { prototype: object }; Document: { prototype: object } };
  if (all.Iterator) without(all.Iterator.prototype, 'map', 'filter', 'take', 'drop', 'flatMap', 'reduce', 'toArray', 'forEach', 'some', 'every', 'find');
  without(Promise, 'try'); without(RegExp, 'escape'); without(Error, 'isError'); without(Math, 'sumPrecise', 'f16round'); without(URL, 'parse');
  without(Uint8Array, 'fromBase64', 'fromHex'); without(Uint8Array.prototype, 'toBase64', 'toHex', 'setFromBase64');
  without(Map.prototype, 'getOrInsert', 'getOrInsertComputed'); without(all.HTMLDialogElement.prototype, 'requestClose');
  without(globalThis, 'Temporal', 'Iterator', 'requestIdleCallback', 'cancelIdleCallback', 'scheduler', 'showSaveFilePicker', 'showOpenFilePicker', 'EyeDropper');
  without(all.Document.prototype, 'startViewTransition');
}
export class Stage {
  readonly site: Site;
  /** The folder with the app, for a flow that starts another server. */ readonly app: string;
  /** What went wrong inside a page without anyone looking for it. */ readonly problems: string[] = [];
  /** Requests that were refused or lost. Many are expected, so they only help to understand a flow that failed. */ readonly refused: string[] = [];
  readonly #browser: Browser;
  readonly #isOlder: boolean;
  readonly #contexts: BrowserContext[] = [];
  constructor(browser: Browser, site: Site, app: string, isOlder = false) { this.#isOlder = isOlder; this.#browser = browser; this.site = site; this.app = app; }

  async page(size: { width: number; height: number } = { width: 1380, height: 860 }, more: BrowserContextOptions = {}): Promise<Page> {
    const context = await this.#browser.newContext({ viewport: size, locale: 'en-GB', timezoneId: 'Europe/Berlin', ...more });
    this.#contexts.push(context);
    if (this.#isOlder) await context.addInitScript(makeOlder);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: this.site.url });
    const page = await context.newPage();
    page.setDefaultTimeout(25_000);
    page.on('response', (answer) => { if (answer.status() >= 400) this.refused.push(`${answer.status()} ${answer.request().method()} ${new URL(answer.url()).pathname}`); });
    page.on('requestfailed', (request) => { this.refused.push(`${request.failure()?.errorText ?? 'lost'} ${request.method()} ${new URL(request.url()).pathname}`); });
    page.on('pageerror', (error) => { this.problems.push(`error in the page: ${error.message}`); });
    // The browser itself reports every refused request. Whether one was expected is what a flow looks at.
    page.on('console', (message) => {
      if (!['error', 'warning'].includes(message.type()) || message.text().startsWith('Failed to load resource')) return;
      // Extensions are denied more than some browsers know, for example Chrome on Linux.
      if (message.text().startsWith('Error with Permissions-Policy header: Unrecognized feature:')) return;
      // The same for a live connection with a session that has just ended.
      (message.text().includes('HTTP Authentication failed; no valid credentials') ? this.refused : this.problems).push(`${message.type()}: ${message.text()}`);
    });
    return page;
  }
  /** Ada owns the workspace, Ben is an editor of the base. Cem has only the interface that `addDemoInterface` makes. */
  async signIn(who: 'ada' | 'ben' | 'cem', path = '/', size?: { width: number; height: number }): Promise<Page> {
    const { email, password } = who === 'cem' ? GUEST : PEOPLE[who === 'ada' ? 0 : 1];
    const page = await this.page(size);
    await page.goto(this.site.url);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    // Whoever has only one interface is there at once.
    await page.getByRole('heading', { name: who === 'cem' ? 'Good to have you here' : 'Workspaces' }).waitFor();
    if (path !== '/') await page.goto(`${this.site.url}${path}`);
    return page;
  }
  /** For the report about a flow that failed: what each page says at that moment, and what the server refused. */
  async state(): Promise<string[]> {
    const said = this.#contexts.flatMap((context) => context.pages()).map((page) => page.locator('[role=status], [role=alert]').allInnerTexts().catch(() => []));
    return [...(await Promise.all(said)).map((texts, index) => `page ${index + 1} says: ${texts.join(' | ').slice(0, 300) || 'nothing'}`), `refused: ${this.refused.slice(-12).join(', ') || 'nothing'}`];
  }
  async close(): Promise<void> { await Promise.all(this.#contexts.map((context) => context.close())); }
  get projects(): string { return `/${this.site.baseId}/${this.site.tables.projects.id}`; }
  get projectsApi(): string { return `/bases/${this.site.baseId}/tables/${this.site.tables.projects.id}`; }
  /** The first records as the server has them, to see that something was saved and not only drawn. */
  async records(): Promise<{ id: string; fields: Record<string, unknown> }[]> {
    return (await this.site.ada.send<{ records: { id: string; fields: Record<string, unknown> }[] }>('POST', `${this.projectsApi}/records/query`, {})).records;
  }
  fieldId(name: string): string {
    const id = this.site.fields.get(name);
    assert(id, `The demo has no field "${name}"`);
    return id;
  }
}
export const cell = (page: Page, row: number, column: number): Locator => page.locator(`#cell-${row}-${column}`);
export const panel = (page: Page): Locator => page.getByRole('complementary', { name: 'Record' });
/** Waits until it is so. The limit is high because other programs can make everything slow; how fast something is, only the flow "large" measures. */
export async function until<T>(look: () => Promise<T>, isSo: (value: T) => boolean, what: string): Promise<T> {
  let last: T | undefined;
  for (const end = Date.now() + 25_000; Date.now() < end;) {
    last = await look();
    if (isSo(last)) return last;
    await new Promise((resolve) => { setTimeout(resolve, 60); });
  }
  throw new Error(`${what}. It is ${JSON.stringify(last)?.slice(0, 300)}`);
}
export const shows = (place: Locator, text: string): Promise<string> => until(() => place.innerText(), (now) => now.trim() === text, `Expected ${JSON.stringify(text)}`);
/** All windows of the browser have one clipboard, and other flows use it at the same time. So the text goes there at the last moment, and only pasting follows. */
export async function paste(page: Page, text: string): Promise<void> {
  await until(async () => { await page.evaluate(`navigator.clipboard.writeText(${JSON.stringify(text)})`); return page.evaluate<string>('navigator.clipboard.readText()'); }, (now) => now.replaceAll('\r\n', '\n') === text, 'The text is on the clipboard');
  await page.keyboard.press('ControlOrMeta+v');
}
/** Nothing may stick out at the side of a small screen. */
export async function fits(page: Page): Promise<void> { assert.equal(await page.evaluate('document.documentElement.scrollWidth - innerWidth'), 0, 'The page is wider than the screen'); }
