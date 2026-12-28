import { hash, randomBytes } from 'node:crypto';
import { ID_PREFIXES, isId } from '@sharetable/shared';
import type { Id, IdKind } from '@sharetable/shared';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const RANDOM_LENGTH = 14;
/** Anything that could be an ID. A word such as "selectRecordsFast" looks like one too, so only known ones are replaced. */
const LIKE_AN_ID = /(?<![A-Za-z0-9])[a-z]{3}[A-Za-z0-9]{14}(?![A-Za-z0-9])/g;

/**
 * New IDs for everything in a parcel. The new one follows from the old one and a key that only this work knows, so the same thing gets
 * the same ID wherever it is named, and millions of records need no list in memory.
 */
export class Renewal {
  readonly #key = randomBytes(32).toString('hex');
  readonly #known = new Map<string, string>();
  /** Records that settings name. Which of them exist is only clear once all records were read. */ readonly #wanted = new Set<string>();

  id<K extends IdKind>(kind: K, old: Id<K>): Id<K> {
    let out = '';
    for (let round = 0; out.length < RANDOM_LENGTH; round += 1) {
      // As in `newId`: higher bytes would favour some letters.
      for (const byte of hash('sha256', `${this.#key}${round} ${old}`, 'buffer')) if (byte < 248 && out.length < RANDOM_LENGTH) out += ALPHABET[byte % 62];
    }
    return `${ID_PREFIXES[kind]}${out}` as Id<K>;
  }

  /** From now on `inside` replaces it. `to`: somebody or something that is there already. */
  know<K extends IdKind>(kind: K, old: Id<K>, to = this.id(kind, old)): Id<K> { this.#known.set(old, to); return to; }
  /** Looks for records in the settings of the parcel. */
  wantRecordsIn(text: string): void { for (const [found] of text.matchAll(LIKE_AN_ID)) if (found.startsWith(ID_PREFIXES.record)) this.#wanted.add(found); }
  /** For each record that is really there. */
  recordArrived(old: Id<'record'>, to: Id<'record'>): void { if (this.#wanted.has(old)) this.#known.set(old, to); }
  /** Learns the records that this text names, if `isThere` says that they came along. */
  knowRecordsIn(text: string, isThere: (old: Id<'record'>) => boolean): void {
    if (!text.includes(ID_PREFIXES.record)) return;
    for (const [found] of text.matchAll(LIKE_AN_ID)) if (isId('record', found) && !this.#known.has(found) && isThere(found)) this.know('record', found);
  }
  /** Whether some settings name a record, so that they have to be renewed once more after the records. */
  get namesRecords(): boolean { return this.#wanted.size > 0; }

  /** After the records: those that settings name and that are not there. They stay as they are written, and mean nothing here. */
  get missingRecords(): string[] { return [...this.#wanted].filter((old) => !this.#known.has(old)); }

  text(text: string): string { return text.replace(LIKE_AN_ID, (found) => this.#known.get(found) ?? found); }
  /** Settings of any kind: whole values, keys, and IDs inside of formulas and scripts. */
  inside<T>(value: T): T;
  inside(value: unknown): unknown {
    if (typeof value === 'string') return this.text(value);
    if (Array.isArray(value)) return value.map((one: unknown) => this.inside(one));
    if (typeof value !== 'object' || value === null) return value;
    // `fromEntries` makes a plain property even of "__proto__".
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [this.text(key), this.inside(one)]));
  }
}
