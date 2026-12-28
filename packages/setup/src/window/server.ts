import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { webAddress } from './browser.ts';
import { SCRIPT } from './script.ts';
import { STYLE } from './style.ts';

const THIS_COMPUTER = '127.0.0.1';
const LONGEST_FORM = 16_384;
/** Loading the next page takes a moment in which no page is there. */
const GONE_MS = 4000;
/** The first start of a browser on a slow computer. */
const FIRST_WINDOW_MS = 180_000;

export interface Asked { method: 'GET' | 'POST'; /** Such as `/data`. */ path: string; form: URLSearchParams; query: URLSearchParams; /** As the browser lists them. */ languages: string[]; /** The name of the browser. */ agent?: string }
/** `to`: another page here. */
export type Told = { page: string } | { to: string };
/** `say`: a line for whoever waits. `to`: another page here. */
export type News = { say: string } | { to: string };
/** A way from here to somewhere else, for one browser. `until`: as long as somebody is awaited on it. null: as long as this is open. */
interface Way { to: string; until: number | null; taken: () => void }
export interface Pages {
  /** null: there is no such page. Addresses inside of pages are relative (`data`), because the secret stands before them. */ answer(asked: Asked): Told | null | Promise<Told | null>;
  /** What a page has to know that has only just been loaded. */ newsFor(page: string): News | null;
  /** Something is being done that has to come to its end, with or without a window. */ readonly isBusy: boolean;
}

const HEADERS = {
  'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
  // Not "no-referrer": then a browser would say "null" as the origin of a form.
  'referrer-policy': 'same-origin',
};
const isSame = (a: string, b: string): boolean => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * The pages of one window. Only this computer is listened to, and only whoever has the secret gets an answer. The address that a browser is started with can be seen
 * by other programs, so what stands in it works once: it is exchanged for the real secret.
 */
export class PageServer {
  /** Resolves when no window is left. */ readonly ended: Promise<void>;
  readonly #server: Server;
  readonly #pages: Pages;
  readonly #secret = randomBytes(24).toString('base64url');
  #entrance: string | null = randomBytes(24).toString('base64url');
  readonly #ways = new Map<string, Way>();
  /** With the name of the page. */ readonly #open = new Map<ServerResponse, string>();
  #timer: NodeJS.Timeout | null = null;
  readonly #gone: number;
  readonly #first: number;
  /** A browser was started, and its window hasn't come yet. */ #awaitedUntil = 0;
  #isOver = false;
  #wasSeen = false;

  private constructor(pages: Pages, server: Server, gone: number, first: number) {
    this.#pages = pages;
    this.#server = server;
    this.#gone = gone;
    this.#first = first;
    this.ended = once(server, 'close').then(() => {});
    server.on('request', (request, response) => {
      this.#answer(request, response).catch(() => { if (!response.headersSent) this.#nothing(response); else response.destroy(); });
    });
    this.#lookLater(first);
  }
  static async start(pages: Pages, { gone = GONE_MS, first = FIRST_WINDOW_MS } = {}): Promise<PageServer> {
    const server = createServer({ requestTimeout: 10_000, headersTimeout: 10_000 }).listen(0, THIS_COMPUTER);
    await once(server, 'listening');
    return new PageServer(pages, server, gone, first);
  }

  get #origin(): string { return `http://${THIS_COMPUTER}:${(this.#server.address() as AddressInfo | null)?.port ?? 0}`; }
  /** false: no browser has ever shown a page. */
  get wasSeen(): boolean { return this.#wasSeen; }
  /** For a browser that is started now. It works once. */
  newWindow(): string {
    this.#entrance ??= randomBytes(24).toString('base64url');
    // The last window may just have been closed, and the end is near. This one gets as long as the first.
    this.#awaitedUntil = Date.now() + this.#first;
    return `${this.#origin}/${this.#entrance}`;
  }
  /**
   * For a browser that shows something else than these pages, such as ShareTable. What stands behind this address may be a secret, and other programs can read with
   * which words a browser was started: so this leads on to it, once. `isAwaited` false: only for somebody who may copy it, so nothing waits for that.
   */
  wayTo(address: string, taken: () => void, isAwaited = true): string {
    const secret = randomBytes(24).toString('base64url');
    this.#ways.set(secret, { to: webAddress(address), until: isAwaited ? Date.now() + this.#first : null, taken });
    return `${this.#origin}/${secret}`;
  }
  /** Tells every open page, or only those with this name. */
  tell(news: News, only?: string): void { for (const [one, page] of this.#open) if (only === undefined || page === only) this.#say(one, news); }
  #say(response: ServerResponse, news: News): void { response.write(`data: ${JSON.stringify('to' in news ? { go: `/${this.#secret}${news.to}` } : news)}\n\n`); }
  close(): void {
    this.#isOver = true;
    if (this.#timer) clearTimeout(this.#timer);
    this.#server.close();
    this.#server.closeAllConnections();
  }

  #lookLater(ms: number): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#open.size > 0) return;
      const more = Math.max(this.#awaitedUntil, ...[...this.#ways.values()].map(({ until }) => until ?? 0)) - Date.now();
      if (this.#pages.isBusy || more > 0) this.#lookLater(Math.max(this.#gone, more)); else this.close();
    }, ms);
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { method, headers: { host, origin } } = request;
    const url = URL.parse(request.url ?? '', this.#origin);
    // A foreign website could come here under a name of its own, or send a form.
    if (!url || host !== new URL(this.#origin).host || (origin !== undefined && origin !== this.#origin) || (method === 'POST' && origin === undefined)) { this.#nothing(response); return; }
    const [, secret = '', ...rest] = url.pathname.split('/');
    if (method === 'GET' && rest.length === 0 && this.#entrance !== null && isSame(secret, this.#entrance)) {
      this.#entrance = null;
      response.writeHead(303, { ...HEADERS, location: `/${this.#secret}/` }).end();
      return;
    }
    if (method === 'GET' && rest.length === 0 && this.#lead(secret, response)) return;
    if (!isSame(secret, this.#secret) || (method !== 'GET' && method !== 'POST')) { this.#nothing(response); return; }
    const path = `/${rest.join('/')}`;
    if (method === 'GET' && path === '/live') { this.#keep(response, url.searchParams.get('on') ?? ''); return; }
    const file = method === 'GET' ? { '/style.css': ['text/css', STYLE], '/script.js': ['text/javascript', SCRIPT] }[path] : undefined;
    if (file) { response.writeHead(200, { ...HEADERS, 'content-type': `${file[0]}; charset=utf-8` }).end(file[1]); return; }
    const form = method === 'POST' ? await readForm(request) : new URLSearchParams();
    if (!form) { this.#nothing(response); return; }
    const languages = (request.headers['accept-language'] ?? '').split(',').map((one) => one.split(';')[0]?.trim() ?? '').filter((one) => one !== '');
    const told = await this.#pages.answer({ method, path, form, query: url.searchParams, languages, agent: request.headers['user-agent'] ?? '' });
    if (!told) this.#nothing(response);
    else if ('to' in told) response.writeHead(303, { ...HEADERS, location: `/${this.#secret}${told.to}` }).end();
    else response.writeHead(200, { ...HEADERS, 'content-type': 'text/html; charset=utf-8' }).end(told.page);
  }
  #lead(secret: string, response: ServerResponse): boolean {
    const [name, way] = [...this.#ways].find(([one]) => isSame(one, secret)) ?? [];
    if (name === undefined || !way) return false;
    this.#ways.delete(name);
    if (way.until !== null && way.until < Date.now()) return false;
    response.writeHead(303, { ...HEADERS, location: way.to, connection: 'close' }).end();
    way.taken();
    // Maybe that was all this was still open for.
    if (this.#open.size === 0) this.#lookLater(this.#gone);
    return true;
  }
  /** The same for everything that isn't right, so nobody learns what is here. */
  #nothing(response: ServerResponse): void {
    response.writeHead(404, { ...HEADERS, 'content-type': 'text/plain; charset=utf-8', connection: 'close' })
      .end('Not found. If this was ShareTable: open it again from its own window, or from the menu of this computer.');
  }
  /** Each page keeps this open. When the last one is gone, so is the window. */
  #keep(response: ServerResponse, page: string): void {
    if (this.#isOver) { this.#nothing(response); return; }
    response.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
    response.write(':\n\n');
    const news = this.#pages.newsFor(page);
    if (news) this.#say(response, news);
    this.#open.set(response, page);
    this.#wasSeen = true;
    this.#awaitedUntil = 0;
    if (this.#timer) clearTimeout(this.#timer);
    response.on('close', () => { this.#open.delete(response); if (this.#open.size === 0 && !this.#isOver) this.#lookLater(this.#gone); });
  }
}

/** null: not a form, or too long. */
async function readForm(request: IncomingMessage): Promise<URLSearchParams | null> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return null;
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    length += part.length;
    if (length > LONGEST_FORM) return null;
    parts.push(part);
  }
  return new URLSearchParams(Buffer.concat(parts).toString('utf8'));
}
