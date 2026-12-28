import { setImmediate } from 'node:timers/promises';
import type { ChangeSync, CreateSync, CreatedSync, Id, LinkedSyncNames, LinkSyncNames, SyncLogPage, SyncOffer, SyncReason, SyncView } from '@sharetable/shared';
import { apart } from '../data/automations/progress.ts';
import { restorePause } from '../data/backups/installation.ts';
import type { Gate } from '../data/gate.ts';
import type { Commit, RecordStore } from '../data/records/store.ts';
import { hasLeftFiles, linkLeftFiles } from '../data/syncs/files.ts';
import type { FileParts } from '../data/files/copies.ts';
import { missing } from '../data/structure/request.ts';
import { endSync, setState } from '../data/syncs/making.ts';
import { tellPaused } from '../data/syncs/news.ts';
import { offerOf } from '../data/syncs/rights.ts';
import type { Holder } from '../data/syncs/rights.ts';
import { readSync, runningSyncs, runningSyncsOf } from '../data/syncs/rows.ts';
import type { End, Sync } from '../data/syncs/rows.ts';
import { logOf, viewOf, viewsOf } from '../data/syncs/views.ts';
import { countRecords } from '../data/syncs/work.ts';
import { change, compare, create, goOn, linkNames, syncIn, takeOver, unlinkNames } from './asked.ts';
import { restUnfit } from './beside.ts';
import type { Judging } from './beside.ts';
import { Round } from './round.ts';

type SyncId = Id<'sync'>;
interface ServiceOptions {
  store: RecordStore; files: FileParts;
  /** The rights of this person at this moment, wherever they are. */ holderOf(userId: Id<'user'>): Holder;
  /** A fault in the program, for the log. */ onError(error: unknown): void;
  inboxChanged(userId: Id<'user'>): void;
}
/** For what no commit says, such as rights that were taken away, and to try again after a fault. */
const TICK_MS = 60_000;
/** After as many faults in a row it is not tried again until somebody lets it go on. */
const MOST_FAULTS = 5;

/** The syncs of a server: brings each change to the other side, one piece of one sync after the other, and answers what people ask about them. */
export class SyncService {
  readonly #options: ServiceOptions;
  readonly #judging: Judging;
  readonly #rounds = new Map<SyncId, { round: Round; faults: number }>();
  /** Those with work, in the order of their turns. */ readonly #waiting = new Set<SyncId>();
  #working: Promise<void> | null = null;
  #stopListening: (() => void) | null = null;
  #timer: NodeJS.Timeout | null = null;
  #isStopped = false;

  constructor(options: ServiceOptions) {
    this.#options = options;
    this.#judging = { store: options.store, holderOf: options.holderOf, pause: (sync, reason) => { this.#pause(sync, reason, null); this.#show(sync); } };
  }

  /** Goes on where the server stopped, and catches up on what was saved meanwhile. */
  start(): void {
    this.#stopListening = this.#options.store.onCommit((commit) => { this.#onCommit(commit); });
    this.#timer = apart(() => setInterval(() => { this.tick(); }, TICK_MS));
    this.#timer.unref();
    this.tick();
  }
  /** The piece at work ends first. Call it before the database closes. */
  async stop(): Promise<void> {
    this.#isStopped = true;
    this.#stopListening?.();
    if (this.#timer) clearInterval(this.#timer);
    await this.#working;
  }
  /** Looks at every sync, whether anything happened or not. */
  tick(): void {
    const { store, onError } = this.#options;
    if (this.#isStopped) return;
    try {
      const running = runningSyncs(store.db);
      for (const id of this.#rounds.keys()) if (!running.includes(id)) this.#rounds.delete(id);
      for (const { round } of this.#rounds.values()) round.rest();
      this.#wake(running);
      if (hasLeftFiles(store.db)) this.#begin();
    } catch (error) { onError(error); }
  }
  /** Ends when no sync has anything to do. */
  async quiet(): Promise<void> { while (this.#working) await this.#working; }

  // What people ask. The routes have checked that they manage access in `baseId`.
  list(holder: Holder, baseId: Id<'base'>): SyncView[] { return viewsOf(this.#options.store, holder, baseId, (id) => this.#progress(id)); }
  offer(holder: Holder, source: End, into: Id<'base'>): SyncOffer { return offerOf(this.#options.store, holder, source, into); }
  create(holder: Holder, baseId: Id<'base'>, input: CreateSync): CreatedSync {
    const made = create(this.#judging, holder, baseId, input);
    this.#wake([made.id, ...made.along.map(({ id }) => id)]);
    return made;
  }
  change(holder: Holder, baseId: Id<'base'>, id: SyncId, input: ChangeSync): SyncView { return this.#after(holder, baseId, id, (sync) => { change(this.#judging, holder, sync, input); }); }
  pause(holder: Holder, baseId: Id<'base'>, id: SyncId): SyncView { return this.#after(holder, baseId, id, (sync) => { this.#pause(sync, 'byPerson', holder.gate.userId); }); }
  goOn(holder: Holder, baseId: Id<'base'>, id: SyncId): SyncView { return this.#after(holder, baseId, id, (sync) => { goOn(this.#options.store, holder, sync); }); }
  takeOver(holder: Holder, baseId: Id<'base'>, id: SyncId): SyncView { return this.#after(holder, baseId, id, (sync) => { takeOver(this.#options.store, holder, sync); }); }
  compare(holder: Holder, baseId: Id<'base'>, id: SyncId): SyncView { return this.#after(holder, baseId, id, (sync) => { compare(this.#options.store, sync); }); }
  linkNames(holder: Holder, baseId: Id<'base'>, id: SyncId, input: LinkSyncNames): LinkedSyncNames {
    const { store } = this.#options;
    const made = linkNames(store, holder, this.#intoBase(holder, baseId, id), input);
    this.#wake([id]);
    return made;
  }
  unlinkNames(holder: Holder, baseId: Id<'base'>, id: SyncId, fieldId: Id<'field'>): void {
    const sync = this.#intoBase(holder, baseId, id);
    unlinkNames(this.#options.store, holder, sync, fieldId);
    this.#show(sync);
  }
  /** Asked from the base of the copy. From the other side there is nothing to link. */
  #intoBase({ gate }: Holder, baseId: Id<'base'>, id: SyncId): Sync {
    const sync = syncIn(this.#options.store, gate, baseId, id);
    if (sync.copy.baseId !== baseId) throw missing();
    return sync;
  }
  end({ gate }: Holder, baseId: Id<'base'>, id: SyncId): void {
    const { store } = this.#options;
    endSync(store, syncIn(store, gate, baseId, id), gate.userId);
    this.#rounds.delete(id);
  }
  log(gate: Gate, baseId: Id<'base'>, id: SyncId, before?: number): SyncLogPage { return logOf(this.#options.store, gate, syncIn(this.#options.store, gate, baseId, id), baseId, before); }

  #after(holder: Holder, baseId: Id<'base'>, id: SyncId, work: (sync: Sync) => void): SyncView {
    const { store } = this.#options;
    work(syncIn(store, holder.gate, baseId, id));
    const sync = syncIn(store, holder.gate, baseId, id);
    this.#show(sync);
    this.#wake(runningSyncsOf(store.db, sync.copy.baseId));
    return viewOf(store, holder, sync, baseId, (one) => this.#progress(one));
  }
  /** Open screens show with the table whether its sync rests. */
  #show({ copy }: Sync): void { this.#options.store.viewsChanged(copy.baseId); }
  #pause(sync: Sync, reason: SyncReason, by: Id<'user'> | null): void {
    const { store, inboxChanged } = this.#options;
    let told: Id<'user'>[] = [];
    setState(store.db, sync.id, reason, new Date(store.nowMs).toISOString(), by, () => { told = tellPaused(store, sync, by); });
    for (const userId of told) inboxChanged(userId);
  }
  #progress(id: SyncId): { done: number; total: number } | null {
    const sync = readSync(this.#options.store.db, id);
    if (!sync || sync.reason !== null || sync.compareAll === 0) return null;
    return this.#rounds.get(id)?.round.progress ?? { done: 0, total: countRecords(this.#options.store.db, sync.source.tableId) };
  }

  #onCommit({ baseId, events, schemaChanged }: Commit): void {
    if (schemaChanged || events.length > 0) this.#wake(runningSyncsOf(this.#options.store.db, baseId));
  }
  #wake(ids: readonly SyncId[]): void {
    if (this.#isStopped) return;
    for (const id of ids) this.#waiting.add(id);
    if (this.#waiting.size > 0) this.#begin();
  }
  /** What a request sets off is not part of it. */
  #begin(): void { if (!this.#isStopped) this.#working ??= apart(() => this.#work()); }
  async #work(): Promise<void> {
    // The request that made the change gets its answer first.
    await setImmediate();
    await this.#linkLeft();
    for (let id = this.#next(); id && !this.#isStopped; id = this.#next()) {
      this.#waiting.delete(id);
      const one = this.#roundOf(id);
      try {
        const more = await one.round.step();
        if (more) this.#waiting.add(id); else one.faults = 0;
      } catch (error) { this.#failed(id, one, error); }
      await setImmediate();
    }
    this.#working = null;
  }
  /** One that can't be linked is a matter of nobody's sync, so it only goes into the log of the server. The next tick tries again. */
  async #linkLeft(): Promise<void> {
    const { store: { db }, files, onError } = this.#options;
    try { if (!restorePause(db) && hasLeftFiles(db)) for (const error of await linkLeftFiles(db, files)) onError(error); } catch (error) { onError(error); }
  }
  #next(): SyncId | undefined { return this.#waiting.values().next().value; }
  #roundOf(id: SyncId): { round: Round; faults: number } {
    const { files, inboxChanged } = this.#options;
    const known = this.#rounds.get(id);
    if (known) return known;
    const made = { round: new Round({ ...this.#judging, files, inboxChanged }, id), faults: 0 };
    this.#rounds.set(id, made);
    return made;
  }
  /** The next tick tries again. */
  #failed(id: SyncId, one: { faults: number }, error: unknown): void {
    const { store, onError } = this.#options;
    onError(error);
    one.faults += 1;
    if (one.faults < MOST_FAULTS) return;
    one.faults = 0;
    try { const sync = readSync(store.db, id); if (sync) { this.#pause(sync, 'problem', null); this.#show(sync); } } catch (again) { onError(again); }
  }
}
