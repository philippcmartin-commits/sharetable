import { host } from '../host.ts';
import type { UrlAsk, UrlParts } from '../host.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import type { URLSearchParams } from './searchParams.ts';
import { paramsOfAddress, renewParams } from './searchParams.ts';

const partsOf = (ask: UrlAsk): UrlParts | null => {
  const answer = host.url(JSON.stringify(ask));
  return answer === '' ? null : JSON.parse(answer) as UrlParts;
};
const askFor = (href: unknown, base: unknown): UrlAsk => ({ href: String(href), ...(base === undefined ? {} : { base: String(base) }) });

/** Node's own parser does the work, so an address means here what it means everywhere. */
export class URL {
  #parts: UrlParts;
  readonly #params: URLSearchParams;
  constructor(href: unknown, base?: unknown) {
    const parts = partsOf(askFor(href, base));
    if (!parts) throw new TypeError('Invalid URL');
    this.#parts = parts;
    this.#params = paramsOfAddress(parts.search, (value) => { this.#parts = partsOf({ href: this.#parts.href, set: { name: 'search', value } }) ?? this.#parts; });
  }
  static canParse(href: unknown, base?: unknown): boolean { return partsOf(askFor(href, base)) !== null; }

  get href(): string { return this.#parts.href; }
  set href(value: unknown) { this.#set('href', value); }
  get origin(): string { return this.#parts.origin; }
  get protocol(): string { return this.#parts.protocol; }
  set protocol(value: unknown) { this.#set('protocol', value); }
  get username(): string { return this.#parts.username; }
  set username(value: unknown) { this.#set('username', value); }
  get password(): string { return this.#parts.password; }
  set password(value: unknown) { this.#set('password', value); }
  get host(): string { return this.#parts.host; }
  set host(value: unknown) { this.#set('host', value); }
  get hostname(): string { return this.#parts.hostname; }
  set hostname(value: unknown) { this.#set('hostname', value); }
  get port(): string { return this.#parts.port; }
  set port(value: unknown) { this.#set('port', value); }
  get pathname(): string { return this.#parts.pathname; }
  set pathname(value: unknown) { this.#set('pathname', value); }
  get search(): string { return this.#parts.search; }
  set search(value: unknown) { this.#set('search', value); }
  get hash(): string { return this.#parts.hash; }
  set hash(value: unknown) { this.#set('hash', value); }
  get searchParams(): URLSearchParams { return this.#params; }
  toString(): string { return this.#parts.href; }
  toJSON(): string { return this.#parts.href; }
  [SHOWN](): Shown { return { kind: 'URL', values: { href: this.#parts.href } }; }

  #set(name: string, value: unknown): void {
    const parts = partsOf({ href: this.#parts.href, set: { name, value: String(value) } });
    if (!parts) throw new TypeError('Invalid URL');
    this.#parts = parts;
    renewParams(this.#params, parts.search);
  }
}
