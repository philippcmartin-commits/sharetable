import { SCRIPT_MOST } from '@sharetable/shared';
import type { Step } from '@sharetable/shared';
import { NestedTooDeep } from './secrets.ts';
import type { Hiding } from './secrets.ts';

type Declared = Extract<Step, { type: 'runScript' }>['outputs'];
const typeOf = (value: unknown): string => (Array.isArray(value) ? 'list' : typeof value);
const WORDS: Record<string, string> = { string: 'a text', number: 'a number', boolean: 'yes or no', list: 'a list', object: 'an object' };

const TOO_LONG = `The outputs of this script are longer than ${SCRIPT_MOST.output.toLocaleString('en-US')} characters together. Save large results in records instead.`;

/** What a script sets with `output.set`, with its secrets hidden. A second value for the same name replaces the first. */
export class Outputs {
  readonly #hide: Hiding;
  readonly #values = new Map<string, { value: unknown; size: number }>();
  #size = 0;
  constructor(hide: Hiding) { this.#hide = hide; }

  /** Returns what is wrong with it, for people. */
  set(name: string, given: unknown): string | null {
    let value: unknown;
    try {
      // Before it is searched for secrets, which takes time that everybody shares. Much deeper than allowed, the stack ends here already.
      if (JSON.stringify(given ?? null).length > SCRIPT_MOST.output) return TOO_LONG;
      value = this.#hide.value(given ?? null);
    } catch (error) {
      if (error instanceof NestedTooDeep || error instanceof RangeError) return `The output “${this.#hide.text(name).slice(0, 100)}” has lists or objects nested too deeply.`;
      throw error;
    }
    const key = String(this.#hide.value(name));
    if (this.#hide.gaveUp) return 'This script sets so much as outputs that its secrets can’t be looked for in all of it. Set less, or save large results in records instead.';
    const size = key.length + JSON.stringify(value).length;
    this.#size += size - (this.#values.get(key)?.size ?? 0);
    this.#values.set(key, { value, size });
    return this.#size > SCRIPT_MOST.output ? TOO_LONG : null;
  }
  /** An output that the step declares has the type later steps count on, or is empty. */
  problem(declared: Declared): string | null {
    for (const { name, type } of declared) {
      const value = this.#values.get(name)?.value ?? null;
      if (value !== null && typeOf(value) !== type) return `The output “${name}” has to be ${WORDS[type]}, but the script set ${WORDS[typeOf(value)]}. Change the script or the type of the output.`;
    }
    return null;
  }
  all(): Record<string, unknown> { return Object.fromEntries([...this.#values].map(([name, { value }]) => [name, value])); }
}
