import type { Leftovers } from '../../data/moving/parcel/left.ts';

const MOST = 3;

/** The same trouble in many values of a field: how often, and a few of them. The list for the report keeps only the first original of an entry. */
export class Examples<T> {
  readonly #found = new Map<string, { count: number; examples: T[] }>();
  see(key: string, example: T): void {
    const found = this.#found.get(key) ?? { count: 0, examples: [] };
    found.count += 1;
    if (found.examples.length < MOST) found.examples.push(example);
    this.#found.set(key, found);
  }
  of(key: string): { count: number; examples: readonly T[] } | undefined { return this.#found.get(key); }
  /** One entry for the whole field, if there is something to say. */
  say(key: string, left: Leftovers, entry: Omit<Parameters<Leftovers['add']>[0], 'count' | 'original'>): void {
    const found = this.#found.get(key);
    if (found) left.add({ ...entry, count: found.count, original: found.examples });
  }
}
