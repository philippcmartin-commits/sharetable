import { createHash } from 'node:crypto';
import { open, rm } from 'node:fs/promises';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { addressIn, destinationOf, hostOf, portOf } from '../../outgoing/destination.ts';
import type { AllowedHost, Resolve } from '../../outgoing/destination.ts';
import { send } from '../../outgoing/request.ts';
import { unpacked } from '../../outgoing/unpack.ts';
import { readJson } from '../../data/moving/parcel/json.ts';
import { messagesOf } from './events.ts';
import { Again, WebProblem } from './problem.ts';
import { realClock, Turns } from './turns.ts';
import type { Clock } from './turns.ts';
import { isRetried, received, troubleOf, waitAskedFor } from './trouble.ts';

export interface WebLimits {
  /** Of one answer, unpacked. */ answerBytes: number; /** For one answer. */ answerSeconds: number; /** So long can a file come without a single byte. */ silentSeconds: number;
  /** After a 429 that doesn't say how long. */ pauseSeconds: number; /** How long the same request is tried again. */ patienceSeconds: number;
}
const LIMITS: WebLimits = { answerBytes: 20_000_000, answerSeconds: 60, silentSeconds: 60, pauseSeconds: 30, patienceSeconds: 600 };
const [FIRST_WAIT_MS, LONGEST_WAIT_MS] = [1000, 30_000];
/** An answer that can't be read, or a file that breaks off, is hardly better the tenth time. */
const MOST_BROKEN = 4;
const MOST_REDIRECTS = 5;

export interface WebOptions {
  /** Where requests may go, as it stands in an address: "api.example.com", with the port if it isn't the usual one. "*.example.com" is every name below it. */
  hosts: readonly string[];
  /** Exceptions in the own network that somebody with the right to do so has allowed. Only these may do without https. */
  allowed?: readonly AllowedHost[];
  /** Goes only to these hosts, written as above. Asked for each request, because it can change. */
  login?: { hosts: readonly string[]; headers(): Readonly<Record<string, string>> };
  /** Counts for `json`, not for files. */ perSecond: number;
  /** Ends everything at once, with its reason as the error. */ signal: AbortSignal;
  limits?: Partial<WebLimits>;
  /** For tests. */ clock?: Clock; resolve?: Resolve; ca?: string;
}
export interface WebAsk {
  /** Sent as JSON with POST. Without it the request is a GET. */ body?: unknown;
  headers?: Readonly<Record<string, string>>;
  /** Of an event stream: whether this message is the answer. The ones before are passed over, and nothing is read after it. */ isAnswer?(message: unknown): boolean;
  /** Instead of the limit of the client. */ patienceSeconds?: number;
}
/** `value`: null if the server refused in another way than with JSON. */
export interface WebAnswer { status: number; headers: IncomingHttpHeaders; value: unknown }

/** Reads other servers, for as long as one move takes. What can go wrong for a while is tried again here, and everything else is a `WebProblem`. */
export class WebClient {
  readonly #options: WebOptions;
  readonly #limits: WebLimits;
  readonly #clock: Clock;
  readonly #turns: Turns;
  constructor(options: WebOptions) {
    this.#options = options;
    this.#limits = { ...LIMITS, ...options.limits };
    this.#clock = options.clock ?? realClock;
    this.#turns = new Turns(options.perSecond, this.#clock);
  }

  /** The answer, also if it is a refusal (3xx and 4xx). It never follows a redirect. */
  async json(address: string, ask: WebAsk = {}): Promise<WebAnswer> {
    const url = this.#target(address);
    const { answerSeconds, answerBytes, patienceSeconds } = this.#limits;
    return this.#persist(ask.patienceSeconds ?? patienceSeconds, async () => {
      await this.#turns.take(this.#options.signal);
      const late = AbortSignal.timeout(answerSeconds * 1000);
      const message = await this.#send(url, ask, AbortSignal.any([this.#options.signal, late]));
      try {
        const [status, host] = [message.statusCode ?? 0, hostOf(url)];
        const content = received(unpacked(message, answerBytes).content, host);
        const isStream = /^text\/event-stream\b/i.test(message.headers['content-type'] ?? '');
        const read = isStream ? await answerIn(messagesOf(content), ask.isAnswer) : readJson(await textOf(content));
        if (!read && status < 300) throw new Again(new WebProblem('broken', host, status), { most: MOST_BROKEN });
        return { status, headers: message.headers, value: read?.value ?? null };
      } catch (error) { throw troubleOf(error, hostOf(url)); } finally { message.destroy(); }
    });
  }

  /** Writes a file to `path`, however often that takes. If it comes to nothing, there is no file. Redirects are followed to hosts on the list. */
  async save(address: string, path: string, most: number): Promise<{ size: number; sha256: string }> {
    const url = this.#target(address);
    try { return await this.#persist(this.#limits.patienceSeconds, () => this.#saveOnce(url, path, most)); } catch (error) { await rm(path, { force: true }); throw error; }
  }
  async #saveOnce(first: URL, path: string, most: number): Promise<{ size: number; sha256: string }> {
    const silent = new AbortController();
    const timer = setTimeout(() => { silent.abort(new Error('Silent')); }, this.#limits.silentSeconds * 1000);
    let message: IncomingMessage | null = null;
    try {
      let url = first;
      for (let redirects = 0; ; redirects += 1) {
        message = await this.#send(url, { headers: { accept: '*/*' } }, AbortSignal.any([this.#options.signal, silent.signal]));
        const [status, { location }] = [message.statusCode ?? 0, message.headers];
        if (status >= 200 && status < 300) break;
        message.destroy();
        if (status < 300 || status > 399 || location === undefined || redirects === MOST_REDIRECTS) throw new WebProblem('status', hostOf(url), status);
        url = this.#target(Buffer.from(location, 'latin1').toString('utf8'), url.href);
      }
      const file = await open(path, 'w');
      try {
        const hash = createHash('sha256');
        let size = 0;
        for await (const chunk of received(unpacked(message, most).content, hostOf(url), MOST_BROKEN)) {
          timer.refresh();
          await file.writeFile(chunk);
          hash.update(chunk);
          size += chunk.length;
        }
        return { size, sha256: hash.digest('hex') };
      } finally { await file.close(); }
    } catch (error) { throw troubleOf(error, hostOf(first)); } finally { clearTimeout(timer); message?.destroy(); }
  }

  /** An address that may be asked. */
  #target(address: string, from = 'https://nowhere.invalid'): URL {
    let url: URL;
    try { url = addressIn(address, from); } catch { throw new WebProblem('refused', URL.parse(address)?.hostname ?? 'nowhere'); }
    const isException = this.#options.allowed?.some(({ host, port }) => host === hostOf(url) && port === portOf(url)) ?? false;
    if (!isListed(url, this.#options.hosts) || (url.protocol !== 'https:' && !isException)) throw new WebProblem('refused', hostOf(url));
    url.hash = '';
    return url;
  }

  /** One try. The head of the answer is here, and it is none that asks to come again. */
  async #send(url: URL, { body, headers, isAnswer }: WebAsk, signal: AbortSignal): Promise<IncomingMessage> {
    const { login, allowed = [], resolve, ca } = this.#options;
    const host = hostOf(url);
    const all = {
      'user-agent': 'ShareTable', accept: isAnswer ? 'application/json, text/event-stream' : 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers, ...(login && isListed(url, login.hosts) ? login.headers() : {}),
    };
    let message: IncomingMessage;
    try {
      // All moves together are one place among those that look up names.
      const destination = await destinationOf(url, { allowed, baseId: 'moving', ...(resolve ? { resolve } : {}) }, signal);
      message = await send({ url, method: body === undefined ? 'GET' : 'POST', headers: new Map(Object.entries(all)), body: body === undefined ? null : Buffer.from(JSON.stringify(body)) }, destination, signal, ca);
    } catch (error) { throw troubleOf(error, host, new Again(new WebProblem('unreachable', host))); }
    const status = message.statusCode ?? 0;
    if (!isRetried(status)) return message;
    message.destroy();
    const waitMs = waitAskedFor(message.headers['retry-after']) ?? (status === 429 ? this.#limits.pauseSeconds * 1000 : null);
    throw new Again(new WebProblem('unreachable', host, status), { waitMs });
  }

  async #persist<T>(patienceSeconds: number, work: () => Promise<T>): Promise<T> {
    const { signal } = this.#options;
    const until = this.#clock.now() + patienceSeconds * 1000;
    for (let tries = 1; ; tries += 1) {
      signal.throwIfAborted();
      try { return await work(); } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof Again)) throw error;
        const waitMs = error.waitMs ?? Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (tries - 1));
        if (tries >= error.most || this.#clock.now() + waitMs > until) throw error.problem;
        if (error.waitMs !== null) this.#turns.pause(waitMs);
        await this.#clock.wait(waitMs, signal);
      }
    }
  }
}

/** Compared with the port, so that another service on the same computer is another host. */
const isListed = ({ host }: URL, hosts: readonly string[]): boolean => hosts.some((one) => (one.startsWith('*.') ? host.endsWith(one.slice(1)) && host.length >= one.length : host === one));

async function textOf(content: AsyncIterable<Buffer>): Promise<string> {
  const parts: Buffer[] = [];
  for await (const chunk of content) parts.push(chunk);
  return Buffer.concat(parts).toString('utf8');
}
async function answerIn(messages: AsyncIterable<string>, isAnswer: WebAsk['isAnswer']): Promise<{ value: unknown } | null> {
  for await (const message of messages) {
    const read = readJson(message);
    if (read && (isAnswer?.(read.value) ?? true)) return read;
  }
  return null;
}
