import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { world } from '../world/world.ts';
import { iterate, pairsOf } from './searchParams.ts';

const NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
function nameOf(name: unknown): string {
  const text = String(name);
  if (!NAME.test(text)) throw new TypeError('This is no name for a header');
  return text.toLowerCase();
}
function valueOf(value: unknown): string {
  const text = String(value).replace(/^[\t\r\n ]+|[\t\r\n ]+$/g, '');
  if (/[\0\r\n]|[^\0-\xFF]/.test(text)) throw new TypeError('The value of a header can\'t have line breaks or characters above 255');
  return text;
}

/** For our own code, in the order of the names. */
export let headerPairs: (headers: Headers) => [string, string][];

export class Headers {
  readonly #values = new Map<string, string>();
  constructor(init?: unknown) {
    if (init === undefined || init === null) return;
    for (const [name, value] of init instanceof Headers ? init.#values : pairsOf(init, 'Headers')) this.append(name, value);
  }
  static { headerPairs = (headers) => [...headers.#values].sort(([a], [b]) => (a < b ? -1 : 1)); }

  append(name: unknown, value: unknown): void {
    const key = nameOf(name);
    const old = this.#values.get(key);
    this.#values.set(key, old === undefined ? valueOf(value) : `${old}, ${valueOf(value)}`);
  }
  delete(name: unknown): void { this.#values.delete(nameOf(name)); }
  get(name: unknown): string | null { return this.#values.get(nameOf(name)) ?? null; }
  has(name: unknown): boolean { return this.#values.has(nameOf(name)); }
  set(name: unknown, value: unknown): void { this.#values.set(nameOf(name), valueOf(value)); }
  forEach(run: (value: string, name: string, all: unknown) => void, self?: unknown): void {
    for (const [name, value] of headerPairs(this)) world.call(run, self, value, name, this);
  }
  keys(): unknown { return iterate(headerPairs(this).map((pair) => pair[0])); }
  values(): unknown { return iterate(headerPairs(this).map((pair) => pair[1])); }
  entries(): unknown { return iterate(headerPairs(this)); }
  [Symbol.iterator](): unknown { return iterate(headerPairs(this)); }
  [SHOWN](): Shown { return { kind: 'Headers', values: Object.fromEntries(headerPairs(this)) }; }
}
