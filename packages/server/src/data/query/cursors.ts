import { randomBytes } from 'node:crypto';
import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { doorQuery } from '../gate.ts';
import type { Gate } from '../gate.ts';

/** Of all lists together. `perOne`: of one person or one link, which everybody who looks through it shares. */
interface Share { records: number; lists: number; perOne: { records: number; lists: number } }
/** Strangers have a share of their own, so that no link can push out the lists of people, and none all those of other links. */
export interface CursorLimits { people: Share; links: Share; idleMs: number }
const CURSOR_LIMITS: CursorLimits = {
  people: { records: 2_000_000, lists: 500, perOne: { records: 2_000_000, lists: 20 } }, links: { records: 500_000, lists: 200, perOne: { records: 250_000, lists: 50 } }, idleMs: 15 * 60_000,
};
/** Who it is and the door they came through. */ export type Holder = Pick<Gate, 'actor' | 'door'>;
interface Kept { from: keyof Pick<CursorLimits, 'people' | 'links'>; person: string; holder: string; key: string; ids: readonly Id<'record'>[]; usedAt: number }
/** Where a query goes on. */ interface Place { secret: string; ids: readonly Id<'record'>[]; position: number }

const holderText = ({ actor, door }: Holder): string => JSON.stringify([actor, doorQuery(door)]);
/** Always the same words, so nobody learns whether a cursor of someone else exists. */
const unknownCursor = (): AppError => new AppError('invalidRequest', 'This cursor is unknown or has expired. Start again without it.', { path: ['cursor'] });

/**
 * The order of a query, kept in memory from its first page on. A cursor only works for the same session or token, through the same door, with the same plan.
 * It has the position in it, so a page that got lost on the way can be asked for again.
 */
export class Cursors {
  readonly #limits: CursorLimits;
  readonly #clock: () => number;
  /** Longest unused first. */ readonly #kept = new Map<string, Kept>();
  #records = 0;
  constructor(clock: () => number, limits: CursorLimits = CURSOR_LIMITS) { this.#clock = clock; this.#limits = limits; }

  keep(holder: Holder, key: string, ids: readonly Id<'record'>[]): string {
    const secret = randomBytes(18).toString('base64url');
    const { actor } = holder;
    const who = actor.kind === 'viewLink' ? { from: 'links', person: actor.viewLinkId } as const : { from: 'people', person: 'userId' in actor && actor.userId ? actor.userId : actor.kind } as const;
    this.#makeRoom(who, ids.length);
    this.#kept.set(secret, { ...who, holder: holderText(holder), key, ids, usedAt: this.#clock() });
    this.#records += ids.length;
    return secret;
  }
  find(cursor: string, holder: Holder, key: string): Place {
    const [, secret = '', position = ''] = /^([\w-]{24})\.(\d{1,9})$/.exec(cursor) ?? [];
    const kept = this.#kept.get(secret);
    if (!kept || this.#isOld(kept) || kept.holder !== holderText(holder) || kept.key !== key || Number(position) > kept.ids.length) throw unknownCursor();
    kept.usedAt = this.#clock();
    this.#kept.delete(secret);
    this.#kept.set(secret, kept);
    return { secret, ids: kept.ids, position: Number(position) };
  }
  /** The list by its secret alone, for a request that names the place itself. */
  list(secret: string, holder: Holder, key: string): readonly Id<'record'>[] {
    try { return this.find(`${secret}.0`, holder, key).ids; } catch { throw new AppError('invalidRequest', 'This list is unknown or was forgotten. Open it again.', { path: ['list'] }); }
  }
  /** Someone has a newer one. Nothing happens if it belongs to somebody else. */
  forget(secret: string, holder: Holder): void {
    const kept = this.#kept.get(secret);
    if (kept?.holder === holderText(holder)) this.#drop(secret, kept);
  }
  size(): { lists: number; records: number } { return { lists: this.#kept.size, records: this.#records }; }

  /** One person can't push out the lists of all others before having used up their own share. */
  #makeRoom({ from, person }: Pick<Kept, 'from' | 'person'>, records: number): void {
    for (const [secret, kept] of this.#kept) if (this.#isOld(kept)) this.#drop(secret, kept);
    const share = this.#limits[from];
    this.#dropFrom((kept) => kept.from === from && kept.person === person, share.perOne, records);
    this.#dropFrom((kept) => kept.from === from, share, records);
  }
  /** The longest unused first, until one more fits. One that is larger than everything is kept alone, or nobody could page through it. */
  #dropFrom(isOne: (kept: Kept) => boolean, most: { records: number; lists: number }, records: number): void {
    const all = [...this.#kept].filter(([, kept]) => isOne(kept));
    let [lists, sum] = [all.length, all.reduce((before, [, { ids }]) => before + ids.length, records)];
    for (const [secret, kept] of all) {
      if (lists < most.lists && sum <= most.records) return;
      this.#drop(secret, kept);
      lists -= 1;
      sum -= kept.ids.length;
    }
  }
  #drop(secret: string, kept: Kept): void { this.#kept.delete(secret); this.#records -= kept.ids.length; }
  #isOld({ usedAt }: Kept): boolean { return Math.abs(this.#clock() - usedAt) > this.#limits.idleMs; }
}
