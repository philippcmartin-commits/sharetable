import { ENGLISH, PARCEL_LIMITS, spoken } from '@sharetable/shared';
import type { LeftOut, Said } from '@sharetable/shared';

/** Characters of all entries together. An original can be a whole script. */
const MOST_TEXT = 20_000_000;
const [LONGEST_WHERE, LONGEST_WHY, LONGEST_ORIGINAL, LONGEST_APART] = [1000, 2000, 200_000, 10_000];

/** Collects what didn't come along or only in another form. The same in many cells is one entry with a count. */
export class Leftovers {
  readonly #entries = new Map<string, LeftOut>();
  #text = 0;
  #more = 0;

  /** `original`: anything, shown as text. `where` as a plain text is made of names, which are never translated. */
  add(one: Omit<LeftOut, 'where' | 'why' | 'original' | 'count'> & { where: Said; why: Said; original?: unknown; count?: number }): void {
    const { what, how, count = 1 } = one;
    const [where, why] = [spoken(one.where, ENGLISH).slice(0, LONGEST_WHERE), spoken(one.why, ENGLISH).slice(0, LONGEST_WHY)];
    const key = JSON.stringify([where, what, how, why]);
    const known = this.#entries.get(key);
    if (known) { known.count += count; return; }
    const original = one.original === undefined ? undefined : (typeof one.original === 'string' ? one.original : JSON.stringify(one.original) ?? '').slice(0, LONGEST_ORIGINAL);
    const said = one.said ?? { ...(typeof one.where === 'string' ? {} : { where: one.where }), ...(typeof one.why === 'string' ? {} : { why: one.why }) };
    const apart = Object.keys(said).length === 0 ? 0 : JSON.stringify(said).length;
    const length = where.length + why.length + apart + (original?.length ?? 0);
    if (this.#entries.size >= PARCEL_LIMITS.left || this.#text + length > MOST_TEXT) { this.#more += 1; return; }
    this.#text += length;
    this.#entries.set(key, { where, what, how, why, count, ...(original === undefined ? {} : { original }), ...(apart > 0 && apart < LONGEST_APART ? { said } : {}) });
  }
  get entries(): LeftOut[] { return [...this.#entries.values()]; }
  /** How many had no place any more. */ get more(): number { return this.#more; }
}
