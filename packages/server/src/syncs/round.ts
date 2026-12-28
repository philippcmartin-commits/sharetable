import { AppError, SYNC_LIMITS } from '@sharetable/shared';
import type { Cause, Id } from '@sharetable/shared';
import { restorePause } from '../data/backups/installation.ts';
import { Pace } from '../data/moving/pace.ts';
import type { RecordStore } from '../data/records/store.ts';
import { bring } from '../data/syncs/apply.ts';
import { Comparison, coupleOf, keyOf } from '../data/syncs/compare.ts';
import type { Couple } from '../data/syncs/compare.ts';
import { linkFiles } from '../data/syncs/files.ts';
import type { FileParts } from '../data/files/copies.ts';
import { eventsAfter, unreadAbout, waitingLooks } from '../data/syncs/looks.ts';
import type { Look } from '../data/syncs/looks.ts';
import { followSource } from '../data/syncs/making.ts';
import { askRecords, endNames, keepUp } from '../data/syncs/names/again.ts';
import { followNames } from '../data/syncs/names/follow.ts';
import { listMore, tablesOf } from '../data/syncs/names/list.ts';
import type { Listing } from '../data/syncs/names/list.ts';
import { originOf } from '../data/syncs/origins.ts';
import type { Origin } from '../data/syncs/origins.ts';
import { readSync, writeNamesSeen } from '../data/syncs/rows.ts';
import type { End, Side, Sync } from '../data/syncs/rows.ts';
import { beginComparison, finishComparison, lookedAt, noteEqual, noteLeft, noteSkipped, passOver, restsOnOther, whyNot } from '../data/syncs/work.ts';
import { restUnfit } from './beside.ts';
import type { Judging } from './beside.ts';

interface RoundParts extends Judging {
  files: FileParts;
  /** Somebody has something new in the inbox. */ inboxChanged(userId: Id<'user'>): void;
}
/** Records at once. Fewer than the last number are never faster, because saving takes its time anyway. */
const [FIRST, MOST, LEAST] = [50, 1000, 10];
/** Around names that are linked: rows at once, each of which costs next to nothing. */
const ROWS = 1000;
/** A change came through more syncs than any honest chain has, and would go on. */
class GoesRound extends Error {}
type Asked = Pick<Look, 'side' | 'id'>;

/** The work of one sync, a piece at a time, so that everybody else gets their turn. What it keeps between two pieces can be lost at any moment. */
export class Round {
  readonly #parts: RoundParts;
  readonly #id: Id<'sync'>;
  readonly #pace = new Pace(FIRST, MOST, LEAST);
  #all: { asked: number; done: number; list: Listing | null } & ReturnType<typeof beginComparison> | null = null;
  /** Events up to here were about other tables. Written down now and then only. */ #passed = 0;
  /** The same for the tables that names are linked to. */ #named = 0;

  constructor(parts: RoundParts, id: Id<'sync'>) { this.#parts = parts; this.#id = id; }
  get progress(): { done: number; total: number } | null { return this.#all && { done: this.#all.done, total: this.#all.looks.length }; }

  /** false: there is nothing more to do for now. */
  async step(): Promise<boolean> {
    const { store, files, holderOf, pause } = this.#parts;
    const known = readSync(store.db, this.#id);
    // In a restored copy nothing happens by itself until somebody lets it.
    if (!known || known.reason !== null || restorePause(store.db)) { this.#all = null; return false; }
    await linkFiles(store.db, files, known);
    for (const tableId of [known.source.tableId, known.copy.tableId, ...tablesOf(known)]) await store.memory.ready(tableId);
    // From here to the end of the piece nobody else has a turn.
    const sync = readSync(store.db, this.#id);
    if (!sync || sync.reason !== null) return false;
    const reason = whyNot(store, holderOf, sync);
    if (reason !== null) { this.#all = null; if (reason !== 'wait') pause(sync, reason); return false; }
    // A link has its other end in the copy of the sync beside.
    if (sync.fields.some(({ how }) => how === 'link') && restUnfit(this.#parts, sync)) return true;
    if (followSource(store, sync, () => restUnfit(this.#parts, sync)) || endNames(store, sync) || restsOnOther(store, sync)) return true;
    try {
      const more = await (sync.compareAll > 0 ? this.#compare(sync) : this.#read(sync));
      await linkFiles(store.db, files, sync);
      return more;
    } catch (error) {
      if (!(error instanceof GoesRound)) throw error;
      this.#all = null;
      pause(sync, 'circle');
      return false;
    }
  }
  /** Writes down how far the events were read, so that a sync without work doesn't count as one that missed something. */
  rest(): void {
    const { store: { db } } = this.#parts;
    const sync = readSync(db, this.#id);
    if (!sync || sync.reason !== null) return;
    if (this.#passed > sync.seenSeq) passOver(db, sync.id, this.#passed);
    if (this.#named > sync.namesSeq && sync.names.length > 0) writeNamesSeen(db, sync.id, this.#named);
  }

  async #compare(sync: Sync): Promise<boolean> {
    const { store } = this.#parts;
    if (this.#all?.asked !== sync.compareAll) this.#all = { asked: sync.compareAll, ...beginComparison(store, sync), done: 0 };
    const all = this.#all;
    if (all.list) { await this.#pace.piece(() => { all.list = listMore(store, sync, all.list!, ROWS); }); return true; }
    if (all.done < all.looks.length) {
      await this.#pace.piece((size) => {
        if (!this.#knowsNames(sync)) return;
        const part = all.looks.slice(all.done, all.done + sizeFor(sync, size));
        this.#look(sync, part, false);
        all.done += part.length;
      });
    }
    // Another one can have been asked for meanwhile. It begins with the next piece.
    if (all.done >= all.looks.length) { finishComparison(store, sync.id, all); this.#all = null; }
    return true;
  }

  async #read(sync: Sync): Promise<boolean> {
    const { store } = this.#parts;
    const { db } = store;
    this.#all = null;
    return this.#pace.piece((size) => {
      if (!this.#knowsNames(sync) || (sync.names.length > 0 && askRecords(store, sync, ROWS))) return true;
      const waiting = waitingLooks(db, sync.id, sizeFor(sync, size));
      if (waiting.looks.length > 0) { this.#look(sync, waiting.looks); lookedAt(db, sync.id, waiting.until); return true; }
      const events = eventsAfter(db, sync, Math.max(sync.seenSeq, this.#passed), sizeFor(sync, size));
      if (!events) return false;
      if (events.looks.length > 0) { this.#look(sync, events.looks); passOver(db, sync.id, events.until); }
      this.#passed = events.until;
      return true;
    });
  }
  /** Before a name is looked for, everything that happened to the names there has to be read, in the same piece. false: there is more of it. */
  #knowsNames(sync: Sync): boolean {
    if (sync.names.length === 0) return true;
    const read = keepUp(this.#parts.store, sync, Math.max(sync.namesSeq, this.#named), ROWS);
    if (read) this.#named = read.until;
    return read === null || read.isAll;
  }
  /** Each record once, with all that is known about how it came to change. `isNamed`: whoever changed it is named on the other side. */
  #look(sync: Sync, asked: readonly Asked[], isNamed = true): void {
    const { store: { db } } = this.#parts;
    const found = new Map<string, { couple: Couple; causes: Cause[] }>();
    const byId = new Map<Id<'record'>, Cause[]>();
    for (const { side, id } of asked) {
      if (byId.has(id)) continue;
      const couple = coupleOf(db, sync, side, id);
      const { causes } = found.get(keyOf(couple)) ?? { causes: [] };
      found.set(keyOf(couple), { couple, causes });
      for (const one of [couple.sourceId, couple.copyId]) if (one) byId.set(one, causes);
    }
    // The records as they are now are brought over, so also what happened to them after the last event of this piece counts.
    for (const { id, cause } of unreadAbout(db, sync, [...byId.keys()])) byId.get(id)?.push(cause);
    const all = [...found.values()].map(({ couple, causes }) => { const origin = originOf(db, sync.id, causes, couple); return { couple, origin: isNamed ? origin : { ...origin, userId: null } }; });
    for (const group of Map.groupBy(all, ({ origin }) => JSON.stringify(origin)).values()) this.#bring(sync, group.map(({ couple }) => couple), group[0]!.origin);
  }

  /** What can't be saved because of one record must not hold up the others. */
  #bring(sync: Sync, couples: readonly Couple[], origin: Origin): void {
    try { this.#both(sync, couples, origin); } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const [first] = couples;
      if (couples.length === 1 && first) { noteSkipped(this.#parts.store, sync.id, first); return; }
      const half = Math.ceil(couples.length / 2);
      this.#bring(sync, couples.slice(0, half), origin);
      this.#bring(sync, couples.slice(half), origin);
    }
  }
  /** First the source gets what people changed in the copy, then the copy what is different in the source, results of formulas included. */
  #both(sync: Sync, couples: readonly Couple[], origin: Origin): void {
    const { store, files, inboxChanged } = this.#parts;
    const send = (side: Side, some: readonly Couple[]): Couple[] => {
      if (some.length === 0) return [];
      // Only what would really change something counts: two sides that are equal by now have come to rest.
      if (origin.passes > SYNC_LIMITS.passes) throw new GoesRound();
      return bring({ store, files }, sync, side, some, this.#causeOn(side === 'source' ? sync.source : sync.copy, sync.id, origin)).left;
    };
    const back = this.#compared(sync, (comparison) => couples.filter((couple) => comparison.toSource(couple) !== null));
    send('source', back);
    const now = couples.map(({ sourceId, copyId }) => (copyId ? coupleOf(store.db, sync, 'copy', copyId) : coupleOf(store.db, sync, 'source', sourceId!)));
    const left = send('copy', this.#compared(sync, (comparison) => now.filter((couple) => comparison.toCopy(couple) !== null)));
    this.#compared(sync, (comparison) => { noteEqual(store.db, sync.id, comparison, now.flatMap(({ copyId }) => (copyId ? [coupleOf(store.db, sync, 'copy', copyId)] : []))); return []; });
    followNames(store, sync, now, this.#causeOn(sync.copy, sync.id, origin));
    const changed = new Set(back.map(({ copyId }) => copyId));
    const own = left.filter(({ copyId }) => changed.has(copyId));
    if (own.length === 0) return;
    noteLeft(store, sync.id, origin.userId, own);
    if (origin.userId) inboxChanged(origin.userId);
  }
  #compared(sync: Sync, work: (comparison: Comparison) => Couple[]): Couple[] {
    const { store } = this.#parts;
    const source = store.lookAtBase(sync.source.baseId);
    const copy = store.lookAtBase(sync.copy.baseId);
    try { return source && copy ? work(new Comparison(sync, source.stage, copy.stage)) : []; } finally { source?.release(); copy?.release(); }
  }
  /** Only people who can open the table there are named in its history. The automation stays in any case, or a loop through two bases would never end. */
  #causeOn({ tableId }: End, syncId: Id<'sync'>, { userId, automation, byStranger, passes }: Origin): Cause {
    const isKnown = userId !== null && this.#parts.holderOf(userId).gate.table(tableId).permissions.size > 0;
    return { userId: isKnown ? userId : null, via: 'sync', sync: { syncId, passes }, ...(automation ? { automation } : {}), ...(byStranger ? { byStranger } : {}) };
  }
}
/** Each link that follows names is about as much work as the record itself. */
const sizeFor = ({ names }: Sync, size: number): number => Math.max(LEAST, Math.floor(size / (1 + names.length)));
