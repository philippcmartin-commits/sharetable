import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { toScript } from '../world/boundary.ts';
import { entriesOf, isObject } from '../world/kinds.ts';
import { world } from '../world/world.ts';
import { decodeUtf8, encodeUtf8 } from './utf8.ts';

type Pair = [name: string, value: string];
const clean = (text: unknown): string => String(text).toWellFormed();

function decoded(text: string): string {
  const bytes = encodeUtf8(text.replaceAll('+', ' '));
  const out: number[] = [];
  for (let at = 0; at < bytes.length; at += 1) {
    const hex = bytes[at] === 0x25 ? String.fromCharCode(bytes[at + 1] ?? 0, bytes[at + 2] ?? 0) : '';
    if (/^[0-9a-f]{2}$/i.test(hex)) { out.push(Number.parseInt(hex, 16)); at += 2; } else out.push(bytes[at] ?? 0);
  }
  return decodeUtf8(new Uint8Array(out)) ?? '';
}
const encoded = (text: string): string =>
  encodeURIComponent(text).replace(/[!'()~]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`).replaceAll('%20', '+');
const textOf = (pairs: readonly Pair[]): string => pairs.map(([name, value]) => `${encoded(name)}=${encoded(value)}`).join('&');

function pairsIn(text: string): Pair[] {
  return text.split('&').filter((part) => part !== '').map((part) => {
    const at = part.indexOf('=');
    return at < 0 ? [decoded(part), ''] : [decoded(part.slice(0, at)), decoded(part.slice(at + 1))];
  });
}
/** The pairs of a list of pairs, an object, or anything of ours that has pairs. */
export function pairsOf(given: unknown, what: string): Pair[] {
  if (given instanceof URLSearchParams) return paramPairs(given);
  if (!isObject(given)) throw new TypeError(`${what} needs an object or a list of pairs`);
  if (!Array.isArray(given)) return Object.keys(given).map((name) => [clean(name), clean(given[name])]);
  return entriesOf(given).map((pair) => {
    if (!Array.isArray(pair) || pair.length !== 2) throw new TypeError(`${what} needs pairs of a name and a value`);
    return [clean(pair[0]), clean(pair[1])];
  });
}
/** What `for (const [name, value] of …)` goes through. */
export const iterate = (list: unknown[]): IterableIterator<unknown> => world.iterate(toScript(list));

/** For our own code. Not members of the class, because a script would see them there. */
let paramPairs: (params: URLSearchParams) => Pair[];
/** The text for a body. null: this is something else. */
export let paramText: (given: unknown) => string | null;
export let paramsOfAddress: (search: string, changed: (text: string) => void) => URLSearchParams;
/** The address changed, so its pairs do without telling it. */
export let renewParams: (params: URLSearchParams, search: string) => void;

export class URLSearchParams {
  #pairs: Pair[];
  /** The address these belong to hears of every change. */
  #changed: ((text: string) => void) | null = null;
  constructor(init: unknown = '') {
    this.#pairs = isObject(init) ? pairsOf(init, 'URLSearchParams') : pairsIn(clean(init).replace(/^\?/, ''));
  }
  static {
    paramPairs = (params) => params.#pairs.map(([name, value]) => [name, value]);
    paramText = (given) => (isObject(given) && #pairs in given ? textOf((given as URLSearchParams).#pairs) : null);
    paramsOfAddress = (search, changed) => {
      const params = new URLSearchParams(search);
      params.#changed = changed;
      return params;
    };
    renewParams = (params, search) => { params.#pairs = pairsIn(search.replace(/^\?/, '')); };
  }

  get size(): number { return this.#pairs.length; }
  append(name: unknown, value: unknown): void { this.#pairs.push([clean(name), clean(value)]); this.#tell(); }
  delete(name: unknown, value?: unknown): void {
    this.#pairs = this.#pairs.filter((pair) => pair[0] !== clean(name) || (value !== undefined && pair[1] !== clean(value)));
    this.#tell();
  }
  get(name: unknown): string | null { return this.#pairs.find((pair) => pair[0] === clean(name))?.[1] ?? null; }
  getAll(name: unknown): string[] { return this.#pairs.filter((pair) => pair[0] === clean(name)).map((pair) => pair[1]); }
  has(name: unknown, value?: unknown): boolean { return this.#pairs.some((pair) => pair[0] === clean(name) && (value === undefined || pair[1] === clean(value))); }
  set(name: unknown, value: unknown): void {
    const first = this.#pairs.find((pair) => pair[0] === clean(name));
    if (!first) { this.append(name, value); return; }
    first[1] = clean(value);
    this.#pairs = this.#pairs.filter((pair) => pair === first || pair[0] !== clean(name));
    this.#tell();
  }
  sort(): void { this.#pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); this.#tell(); }
  forEach(run: (value: string, name: string, all: unknown) => void, self?: unknown): void {
    for (const [name, value] of paramPairs(this)) world.call(run, self, value, name, this);
  }
  keys(): unknown { return iterate(this.#pairs.map((pair) => pair[0])); }
  values(): unknown { return iterate(this.#pairs.map((pair) => pair[1])); }
  entries(): unknown { return iterate(this.#pairs); }
  [Symbol.iterator](): unknown { return iterate(this.#pairs); }
  toString(): string { return textOf(this.#pairs); }
  [SHOWN](): Shown { return { kind: 'URLSearchParams', values: Object.fromEntries(this.#pairs) }; }

  #tell(): void { this.#changed?.(textOf(this.#pairs)); }
}
