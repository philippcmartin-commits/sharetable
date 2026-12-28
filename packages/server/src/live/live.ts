import { LIVE_CLOSE } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { maybeOtherNumber, withUnreadIn } from '../data/notifications/affected.ts';
import { moment } from '../data/query/moment.ts';
import { Turns } from '../data/query/turns.ts';
import { note } from './automations.ts';
import type { ToldRun } from './automations.ts';
import { LiveBudget } from './budget.ts';
import { Connection } from './connection.ts';
import type { LiveSocket } from './connection.ts';
import { Feed } from './feed.ts';
import { RuleDays, inboxOf } from './inbox.ts';
import { LIVE_OPTIONS } from './limits.ts';
import type { LiveOptions } from './limits.ts';
import { Quota } from './quota.ts';
import { rightsThrough } from './rights.ts';
import { Teller } from './tell.ts';
import type { TellerParts } from './tell.ts';

interface LiveParts extends TellerParts { options?: Partial<LiveOptions> }

/** Tells open screens what changed: who is connected, and when it is somebody's turn. What each one is told is in `tell.ts`. */
export class Live {
  readonly #parts: LiveParts;
  readonly #limits: LiveOptions;
  readonly #budget: LiveBudget;
  readonly #teller: Teller;
  readonly #quota: Quota;
  readonly #days: RuleDays;
  readonly #connections = new Set<Connection>();
  readonly #feeds = new Map<Id<'base'>, Feed>();
  readonly #stopListening: () => void;
  readonly #checks: NodeJS.Timeout;
  #next: { at: number; timer: NodeJS.Timeout } | null = null;
  #isDelivering = false;
  #isStopped = false;

  constructor(parts: LiveParts) {
    this.#parts = parts;
    this.#limits = { ...LIVE_OPTIONS, ...parts.options };
    this.#budget = new LiveBudget(parts.readLimits, () => parts.store.nowMs);
    this.#quota = new Quota(this.#limits);
    this.#teller = new Teller(parts, { limits: this.#limits, budget: this.#budget, feedOf: (baseId) => this.#feedOf(baseId), isStopped: () => this.#isStopped });
    this.#days = new RuleDays(parts.store);
    this.#stopListening = parts.store.onCommit((commit) => {
      if (this.#connections.size > 0) this.#lookAtInboxes(maybeOtherNumber(parts.store.db, commit, this.#people()));
      const feed = this.#feeds.get(commit.baseId);
      if (!feed) return;
      feed.add(commit);
      this.#deliverIn(this.#limits.delayMs);
    });
    this.#checks = setInterval(() => { this.#checkAll(); }, this.#limits.checkEveryMs);
    this.#checks.unref();
  }

  get connections(): number { return this.#connections.size; }
  /** Who has the app open. */
  connected(): { userId: Id<'user'>; windows: number; since: string }[] {
    const byPerson = Map.groupBy(this.#connections, ({ userId }) => userId);
    // The set keeps the order in which they came.
    return [...byPerson].map(([userId, windows]) => ({ userId, windows: windows.length, since: windows[0]?.since ?? '' }));
  }
  /** Everyone has been told everything so far. */ get isIdle(): boolean { return this.#next === null && !this.#isDelivering; }
  /** Who may connect. The HTTP layer has checked host, origin and cookie before. */
  session(secret: string): ReturnType<LiveParts['session']> { return this.#parts.session(secret); }

  open(socket: LiveSocket, secret: string): void {
    const session = this.#parts.session(secret);
    if (this.#isStopped) { socket.close(LIVE_CLOSE.serverStops); return; }
    if (!session || session.mustSetUpSecondFactor) { socket.close(LIVE_CLOSE.sessionEnded); return; }
    const { actor } = session;
    const own = [...this.#connections].filter((one) => one.userId === actor.userId).length;
    if (this.#connections.size >= this.#limits.connections || own >= this.#limits.connectionsPerPerson) { socket.close(LIVE_CLOSE.tooMany); return; }
    const gate = this.#teller.gateOf(actor);
    const rights = rightsThrough(actor, gate, null, []);
    const { userId } = actor;
    const connection = new Connection(socket, { secret, userId, since: new Date(this.#parts.store.nowMs).toISOString(), rights }, this.#limits, {
      message: () => this.#quota.message(userId), records: (count) => this.#quota.records(userId, count), wants: () => { this.#deliverIn(0); },
    });
    connection.inbox = inboxOf(this.#parts.store, gate, userId);
    this.#connections.add(connection);
    socket.on('close', () => { this.#connections.delete(connection); this.#tidy(); });
    connection.send({ type: 'ready', readAt: moment() });
  }

  /** Call it after roles, groups, rules or accounts changed and that is saved. Everyone fetches again, and nothing from before counts any more. */
  accessChanged(): void {
    for (const connection of this.#connections) connection.accessChanged = true;
    this.#deliverIn(0);
  }

  /** Call it after somebody has read notifications: their other screens show the number too. */
  inboxChanged(userId: Id<'user'>): void { this.#lookAtInboxes(new Set([userId])); }
  /** Call it after an automation was changed, switched, moved or removed, and that is saved. */
  automationsChanged(baseId: Id<'base'>): void { if (note(this.#connections, baseId, (news) => { news.list = true; })) this.#deliverIn(this.#limits.delayMs); }
  /** Call it after interfaces or pages were made, changed, published, removed or came back, and that is saved. Notifications can lead to a page, so their number may be another one. */
  interfacesChanged(baseId: Id<'base'>): void {
    const { db } = this.#parts.store;
    this.#lookAtInboxes(withUnreadIn(db, baseId, this.#people()));
    for (const connection of this.#connections) if (connection.watch?.baseId === baseId) connection.interfacesDue = true;
    this.#deliverIn(this.#limits.delayMs);
  }
  /** Call it after runs were added, started or ended. An empty list: too many to name. */
  runsChanged(baseId: Id<'base'>, runs: readonly ToldRun[]): void { if (note(this.#connections, baseId, (news) => { news.add(runs); })) this.#deliverIn(this.#limits.delayMs); }
  #lookAtInboxes(users: ReadonlySet<Id<'user'>>): void {
    const theirs = [...this.#connections].filter(({ userId }) => users.has(userId));
    for (const connection of theirs) connection.inboxDue = true;
    if (theirs.length > 0) this.#deliverIn(this.#limits.delayMs);
  }

  async close(): Promise<void> {
    this.#isStopped = true;
    this.#stopListening();
    clearInterval(this.#checks);
    if (this.#next) clearTimeout(this.#next.timer);
    const left = [...this.#connections];
    if (left.length === 0) return;
    let timer: NodeJS.Timeout | undefined;
    const gone = Promise.all(left.map((connection) => new Promise<void>((resolve) => { connection.onGone(resolve); connection.close(LIVE_CLOSE.serverStops); })));
    await Promise.race([gone, new Promise((resolve) => { timer = setTimeout(resolve, this.#limits.closeMs); })]);
    clearTimeout(timer);
    for (const connection of left) connection.cutOff();
  }

  /** Call it after sessions may have ended. Looks at session and rights of every connection and says something only where they changed. */
  check(): void {
    const isNewDay = this.#days.hasChanged();
    for (const connection of this.#connections) { connection.mustCheck = true; connection.inboxDue ||= isNewDay; }
    this.#deliverIn(0);
  }
  #people(): Set<Id<'user'>> { return new Set([...this.#connections].map(({ userId }) => userId)); }
  #checkAll(): void {
    for (const connection of this.#connections) connection.ping();
    this.#quota.tidy();
    const here = this.#people();
    this.#budget.forget((userId) => !here.has(userId));
    this.check();
  }
  #deliverIn(ms: number): void {
    const at = performance.now() + ms;
    if (this.#isStopped || (this.#next && this.#next.at <= at)) return;
    if (this.#next) clearTimeout(this.#next.timer);
    this.#next = { at, timer: setTimeout(() => { this.#next = null; void this.#deliverAll(); }, ms) };
  }
  /** One after the other, with breaks for other requests. Each gets everything up to its own turn, so what it is told always fits what a query says then. */
  async #deliverAll(): Promise<void> {
    if (this.#isDelivering) return;
    this.#isDelivering = true;
    const turns = new Turns();
    try {
      for (const connection of [...this.#connections]) {
        if (this.#isStopped) return;
        if (connection.isDue()) await this.#teller.tell(connection, turns);
        if (turns.due()) await turns.next();
      }
    } finally { this.#isDelivering = false; }
    this.#tidy();
    // Came in during the round, or belongs to someone who still has to read.
    if ([...this.#connections].some((connection) => connection.isDue())) this.#deliverIn(this.#limits.delayMs);
  }

  #feedOf(baseId: Id<'base'>): Feed {
    const feed = this.#feeds.get(baseId) ?? new Feed();
    this.#feeds.set(baseId, feed);
    return feed;
  }
  /** Forgets commits that everyone knows, and bases that nobody watches. */
  #tidy(): void {
    const known = new Map<Id<'base'>, number>();
    for (const { watch, isOpen } of this.#connections) if (watch && isOpen) known.set(watch.baseId, Math.min(watch.position, known.get(watch.baseId) ?? Infinity));
    for (const [baseId, feed] of this.#feeds) {
      const position = known.get(baseId);
      if (position === undefined) this.#feeds.delete(baseId); else feed.forget(position);
    }
  }
}
