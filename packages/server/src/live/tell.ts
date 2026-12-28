import { LIVE_CLOSE } from '@sharetable/shared';
import type { AccessService, Actor, Cause, Door, Id, LiveMessage } from '@sharetable/shared';
import type { Gate } from '../data/gate.ts';
import type { ReadLimits } from '../data/query/budget.ts';
import { moment } from '../data/query/moment.ts';
import type { Turns } from '../data/query/turns.ts';
import type { RecordStore } from '../data/records/store.ts';
import { tellAutomations } from './automations.ts';
import type { LiveBudget } from './budget.ts';
import type { Connection } from './connection.ts';
import { describe } from './describe.ts';
import { whatToFetch } from './fetch.ts';
import type { Feed } from './feed.ts';
import { tellUnread } from './inbox.ts';
import type { LiveOptions } from './limits.ts';
import type { Delivery, Found, News, Part } from './part.ts';
import { rightsThrough } from './rights.ts';
import type { Rights } from './rights.ts';
import { Watch, compareAll } from './watch.ts';

type UserActor = Extract<Actor, { kind: 'user' }>;
export interface TellerParts {
  store: RecordStore;
  /** Settings. Live updates have a budget of their own with these numbers. */ readLimits(): ReadLimits;
  createGate(actor: Actor, door: Door, via: Cause['via']): Gate;
  access: Pick<AccessService, 'can' | 'canGrant'>;
  /** Who is behind this cookie, without counting as use of the session. null: nobody any more. */ session(secret: string): { actor: UserActor; mustSetUpSecondFactor: boolean } | null;
  /** Gets the kind of an error and where in the code it happened, never its message: that could hold an ID or a value. */ log(error: string): void;
}

/** What all connections share. */
interface Round { limits: LiveOptions; budget: LiveBudget; feedOf(baseId: Id<'base'>): Feed; isStopped(): boolean }

/** After that many tries in vain, news are worked out in one go. */
const DISTURBED_AT_MOST = 2;

/**
 * What one connection is told. Every delivery looks at the session and the rights as they are at that moment, and works out
 * what this one person saw before and sees now. Nobody is told anything that a query would not give them.
 */
export class Teller {
  readonly #parts: TellerParts;
  readonly #round: Round;
  constructor(parts: TellerParts, round: Round) { this.#parts = parts; this.#round = round; }

  gateOf(actor: UserActor): Gate { return this.#parts.createGate(actor, { via: 'base' }, 'app'); }
  /** Everything this connection has to be told now. */
  async tell(connection: Connection, turns: Turns): Promise<void> {
    if (!connection.isOpen || connection.isStalled()) return;
    try {
      // If something changed meanwhile, the next round begins anew.
      if (await this.#tellNews(connection, turns)) this.#takeWanted(connection);
      if (connection.inboxDue && connection.isOpen) this.#tellNumber(connection);
      const person = connection.automations && connection.isOpen ? this.#personOf(connection) : null;
      if (person) tellAutomations(connection, person.actor, this.#parts.access);
    } catch (error) {
      this.#parts.log(placeOf(error));
      connection.close(LIVE_CLOSE.serverError);
    }
  }
  #tellNumber(connection: Connection): void {
    connection.inboxDue = false;
    const person = this.#personOf(connection);
    if (person) tellUnread(connection, this.#parts.store, person.gate);
  }
  /** The person as they are now. A new gate each time, because it remembers its answers. */
  #personOf(connection: Connection): { actor: UserActor; gate: Gate } | null {
    const session = this.#parts.session(connection.secret);
    if (session && !session.mustSetUpSecondFactor) return { actor: session.actor, gate: this.gateOf(session.actor) };
    connection.close(LIVE_CLOSE.sessionEnded);
    return null;
  }

  /** false: it has to be done again, or there is nobody any more. Nothing was sent then. */
  async #tellNews(connection: Connection, turns: Turns): Promise<boolean> {
    const person = this.#personOf(connection);
    if (!person) return false;
    connection.mustCheck = false;
    const { gate, actor } = person;
    const { watch } = connection;
    const look = watch && this.#parts.store.lookAtBase(watch.baseId);
    try {
      const stage = look?.stage ?? null;
      const readAt = moment();
      const send = (news: readonly News[]): void => { for (const one of news) connection.send({ ...one, readAt } as LiveMessage); };
      const changes = watch?.feed.since(watch.position) ?? null;
      const end = watch?.feed.end ?? 0;
      const parts = watch?.through(gate) ?? [];
      const rights = rightsThrough(actor, gate, stage, parts);
      const isSame = rights.who === connection.rights.who && rights.text === connection.rights.text;
      const isOther = !isSame || connection.accessChanged || connection.interfacesDue || changes?.structure;
      const about = watch && isOther ? describe(this.#parts, actor, gate, watch.baseId, parts.map(({ part }) => part.door)) : watch?.about ?? null;
      const { records: fetch, interfaces } = whatToFetch({ connection, rights, isSame, about, changes });
      const wasDue = connection.interfacesDue;
      connection.interfacesDue = false;
      const delivery: Delivery = { userId: actor.userId, budget: this.#round.budget, limits: this.#round.limits, turns: connection.disturbed < DISTURBED_AT_MOST ? turns : null };
      let found = new Map<Part, Found[]>();
      // Whoever fetches everything again needs no records.
      const compares = fetch === null || (fetch === 'structure' && isSame && !changes?.rebuilt);
      if (watch && stage && changes && compares) {
        // What was saved in a break can also be the reason for an error.
        let problem: { error: unknown } | null = null;
        try { found = await compareAll(parts, stage, changes, delivery); } catch (error) { problem = { error }; }
        if (!connection.isOpen || this.#round.isStopped()) return false;
        const holds = this.#stillHolds(connection, { end, rights });
        if (problem && holds) throw problem.error;
        if (!holds) { connection.disturbed += 1; connection.mustCheck = true; connection.interfacesDue ||= wasDue; return false; }
      }
      connection.disturbed = 0;
      connection.rights = rights;
      connection.accessChanged = false;
      // Other rights: other notifications are in sight.
      if (fetch === 'access') { connection.inboxDue = true; send([{ type: 'access' }]); }
      if (watch && fetch === 'structure') send([{ type: 'structure', baseId: watch.baseId }]);
      if (watch && interfaces) send([{ type: 'interfaces', baseId: watch.baseId }]);
      if (!watch || !about) return true;
      watch.position = end;
      watch.about = about;
      for (const { part, gate: own } of parts) {
        if (compares) send(part.told(found.get(part) ?? [], own, delivery)); else part.lookAgain(stage, own);
        if (stage && changes && fetch !== 'access') send(part.comments(stage, changes, own));
      }
      return true;
    } finally { look?.release(); }
  }
  /** After breaks: nothing was saved, and session and rights are the same. */
  #stillHolds(connection: Connection, { end, rights }: { end: number; rights: Rights }): boolean {
    const { watch } = connection;
    if (!watch || watch.feed.end !== end || connection.accessChanged) return false;
    const person = this.#personOf(connection);
    if (!person) return false;
    const look = this.#parts.store.lookAtBase(watch.baseId);
    try {
      const now = rightsThrough(person.actor, person.gate, look?.stage ?? null, watch.through(person.gate));
      return now.who === rights.who && now.text === rights.text;
    } finally { look?.release(); }
  }
  /** Only after the news, so that changes from before still count for the records named before. */
  #takeWanted(connection: Connection): void {
    const { wanted, watch } = connection;
    if (!wanted || !connection.isOpen || (watch && watch.position < watch.feed.end)) return;
    const person = this.#personOf(connection);
    if (!person) return;
    connection.wanted = null;
    const look = this.#parts.store.lookAtBase(wanted.baseId);
    try {
      const { actor, gate } = person;
      const readAt = moment();
      const next = new Watch(wanted, this.#round.feedOf(wanted.baseId), look?.stage ?? null, gate);
      const before = watch?.baseId === wanted.baseId ? watch : null;
      const parts = next.through(gate);
      const fresh = next.newSince(before);
      next.about = describe(this.#parts, actor, gate, wanted.baseId, parts.map(({ part }) => part.door), before?.about);
      connection.watch = next;
      connection.rights = rightsThrough(actor, gate, look?.stage ?? null, parts);
      connection.send({ type: 'watching', baseId: wanted.baseId, tables: fresh.tables, ...(fresh.pages.length > 0 ? { pages: fresh.pages } : {}), readAt });
      for (const missing of next.missing.splice(0)) connection.send({ ...missing, readAt });
    } finally { look?.release(); }
  }
}

/** Kind and place of an error, without its message. */
function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  return [error.name, ...(error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line))].join('\n');
}
