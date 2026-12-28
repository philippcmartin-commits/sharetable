import type { ScriptCalls } from '../../../../shared/src/index.ts';
import { ask } from '../calls.ts';
import { most } from '../host.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { isObject } from '../world/kinds.ts';
import { watched } from './abort.ts';
import type { AbortSignal } from './abort.ts';
import { fromBase64, toBase64 } from './base64.ts';
import { Body, bodyBytes, peekBody } from './body.ts';
import type { Bytes } from './body.ts';
import { Headers, headerPairs } from './headers.ts';
import { URL } from './url.ts';

type Redirect = ScriptCalls['fetch']['ask']['redirect'];
type Answer = ScriptCalls['fetch']['answer'];
interface Options { [name: string]: unknown }
const optionsIn = (given: unknown): Options => {
  if (given === undefined || given === null) return {};
  if (!isObject(given)) throw new TypeError('The options need to be an object, like { method: "POST" }');
  return given;
};

const COMMON = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'];
function methodOf(given: unknown): string {
  const method = String(given);
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(method)) throw new TypeError('This is no HTTP method');
  return COMMON.includes(method.toUpperCase()) ? method.toUpperCase() : method;
}
function redirectOf(given: unknown): Redirect {
  if (given === 'follow' || given === 'error' || given === 'manual') return given;
  throw new TypeError('"redirect" is "follow", "error" or "manual"');
}

export class Request extends Body {
  readonly #url: string;
  readonly #method: string;
  readonly #headers: Headers;
  readonly #redirect: Redirect;
  readonly #signal: AbortSignal | null;
  constructor(input: unknown, init?: unknown) {
    const options = optionsIn(init);
    const from = isObject(input) && #url in input ? input as unknown as Request : null;
    const method = methodOf(options['method'] ?? from?.method ?? 'GET');
    const { bytes, type } = options['body'] === undefined && from ? { bytes: peekBody(from), type: null } : bodyBytes(options['body']);
    if (bytes && (method === 'GET' || method === 'HEAD')) throw new TypeError(`A ${method} request can't have a body`);
    if (bytes && bytes.length > most.requestBytes) throw new RangeError(`A request can send at most ${most.requestBytes / 1_000_000} MB, this body has ${(bytes.length / 1_000_000).toFixed(1)} MB`);
    super(bytes);
    this.#url = from ? from.#url : new URL(input).href;
    this.#method = method;
    this.#headers = new Headers(options['headers'] ?? from?.headers);
    if (type && !this.#headers.has('content-type')) this.#headers.set('content-type', type);
    this.#redirect = redirectOf(options['redirect'] ?? from?.redirect ?? 'follow');
    const signal = options['signal'] === undefined ? from?.signal ?? null : options['signal'];
    if (signal !== null && !watched(signal)) throw new TypeError('"signal" needs to come from an AbortController');
    this.#signal = signal as AbortSignal | null;
  }
  get url(): string { return this.#url; }
  get method(): string { return this.#method; }
  get headers(): Headers { return this.#headers; }
  get redirect(): Redirect { return this.#redirect; }
  get signal(): AbortSignal | null { return this.#signal; }
  clone(): Request { return new Request(this); }
  [SHOWN](): Shown { return { kind: 'Request', values: { url: this.#url, method: this.#method, headers: this.#headers } }; }
}

let answered: (answer: Omit<Answer, 'bodyBase64'>, bytes: Bytes | null) => Response;

export class Response extends Body {
  #url = '';
  #redirected = false;
  readonly #status: number;
  readonly #statusText: string;
  readonly #headers: Headers;
  constructor(body?: unknown, init?: unknown) {
    const { bytes, type } = bodyBytes(body);
    super(bytes);
    const options = optionsIn(init);
    this.#status = Number(options['status'] ?? 200);
    if (!Number.isInteger(this.#status) || this.#status < 200 || this.#status > 599) throw new RangeError('The status is a number from 200 to 599');
    this.#statusText = String(options['statusText'] ?? '');
    this.#headers = new Headers(options['headers']);
    if (type && !this.#headers.has('content-type')) this.#headers.set('content-type', type);
  }
  static {
    answered = (answer, bytes) => {
      const response = new Response(bytes, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
      response.#url = answer.url;
      response.#redirected = answer.redirected;
      return response;
    };
  }
  get ok(): boolean { return this.#status >= 200 && this.#status < 300; }
  get status(): number { return this.#status; }
  get statusText(): string { return this.#statusText; }
  get url(): string { return this.#url; }
  get redirected(): boolean { return this.#redirected; }
  get headers(): Headers { return this.#headers; }
  clone(): Response {
    const { status, statusText, url, redirected } = this;
    return answered({ status, statusText, url, redirected, headers: headerPairs(this.#headers) }, peekBody(this));
  }
  [SHOWN](): Shown { return { kind: 'Response', values: { status: this.#status, statusText: this.#statusText, url: this.#url, headers: this.#headers } }; }
}

/** The server sends it. Stopped by a signal: the script goes on at once, but what the server has begun, it ends. */
export async function fetch(input: unknown, init?: unknown): Promise<Response> {
  const request = new Request(input, init);
  const { url, method, redirect } = request;
  const signal = watched(request.signal);
  if (signal?.aborted) throw signal.reason();
  const bytes = peekBody(request);
  const asked = ask('fetch', { url, method, headers: headerPairs(request.headers), bodyBase64: bytes ? toBase64(bytes) : null, redirect });
  if (!signal) return responseOf(await asked.answer);
  const { promise, reject } = Promise.withResolvers<never>();
  const stop = (): void => { asked.leave(); reject(signal.reason()); };
  const leave = signal.listen(stop);
  try { return responseOf(await Promise.race([asked.answer, promise])); } finally { leave(); }
}
const responseOf = (answer: Answer): Response => answered(answer, fromBase64(answer.bodyBase64));
