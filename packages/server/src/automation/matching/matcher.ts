import type { FilterGroup, Id, RunSettings } from '@sharetable/shared';
import { alertOwners } from '../../data/automations/alerts.ts';
import { inBase, inBaseAlone } from '../../data/automations/inBase.ts';
import { isRefillOwed, refillDone } from '../../data/automations/members.ts';
import { dropWaiting, waitingBase } from '../../data/automations/waiting.ts';
import type { Linking } from '../../data/memory/stage.ts';
import { Turns } from '../../data/query/turns.ts';
import type { Commit, RecordStore } from '../../data/records/store.ts';
import { liveBases } from '../../data/structure/places.ts';
import { basisOf, dependsOnTime, isNewDay } from './conditions.ts';
import { Session, isFromDatabase } from './session.ts';
import type { TableAutomation } from './session.ts';

type AutomationId = Id<'automation'>;
interface MatcherOptions {
  store: RecordStore; limits: () => RunSettings;
  /** Where the app is reached, without a slash at the end. For the address of the record in the data of a run. */ address: () => string;
  /** A fault in the program, for the log. The automation gets a failed run, and the others go on. */ onFault: (error: unknown) => void;
}
/** What was checked last for an automation that waits for records to begin to match. */
interface Known { /** `basisOf` its conditions. */ basis: string; /** Compared with the clock. null: not since the server started or the conditions changed. */ comparedMs: number | null }

/** Decides which events start which automations. Everything it has to remember is in the database; `#known` only saves work. */
export class Matcher {
  readonly #options: MatcherOptions;
  readonly #known = new Map<Id<'base'>, Map<AutomationId, Known>>();
  #round: Promise<void> | null = null;
  #hasLooked = false;
  #isSwitching = false;
  #isStopped = false;

  constructor(options: MatcherOptions) { this.#options = options; }

  /** Rounds end at their next pause. What still waits is read after the next start. */
  stop(): void { this.#isStopped = true; }

  /** Reads all waiting events, a few in each transaction, and others get their turn in between. Called again meanwhile, it is the same round. */
  round(): Promise<void> { return this.#round ??= this.#readAll(); }
  async #readAll(): Promise<void> {
    const turns = new Turns();
    // Also puts several saves in a row into one round.
    await turns.next();
    try {
      if (!this.#hasLooked) this.#lookAround();
      const { db } = this.#options.store;
      for (let baseId = waitingBase(db); baseId; baseId = waitingBase(db)) {
        if (this.#isStopped) return;
        this.#in(baseId, (_, session) => { session.readEvents(() => turns.due()); });
        await turns.next();
      }
    } finally { this.#round = null; }
  }

  /**
   * Reads what waits in this base at once, and what the clock changed since the last look. Call it right before a change of tables, fields or
   * views that can't go through `switching`, so that everything before it is judged by the old state.
   */
  finish(baseId: Id<'base'>): void { this.#in(baseId, (stage, session) => { this.#catchUp(stage, session); }); }

  /**
   * For switching on, resuming and publishing, and for a new filter of a view (`usingView`). In one transaction: everything until now counts with
   * the old version, `change` writes the new state, and records that match already don't start anything. `change` must not open a transaction.
   */
  switching<T>(baseId: Id<'base'>, automationIds: readonly AutomationId[], change: () => T): T {
    this.#isSwitching = true;
    try {
      let filled: [AutomationId, Known][] = [];
      const value = inBase(this.#options.store, baseId, (stage) => {
        if (stage) this.#catchUp(stage, this.#session(stage));
        const changed = change();
        if (stage) { const session = this.#session(stage); filled = this.#fill(stage, session, session.automations.filter(({ id }) => automationIds.includes(id))); }
        return changed;
      });
      this.#remember(baseId, filled);
      return value;
    } finally { this.#isSwitching = false; }
  }
  /** Automations that are on and look at this view. */
  usingView(baseId: Id<'base'>, viewId: Id<'view'>): AutomationId[] {
    return this.#in(baseId, (_, { automations }) => automations.filter(({ definition: { trigger } }) => 'viewId' in trigger && trigger.viewId === viewId).map(({ id }) => id)) ?? [];
  }

  /**
   * After every COMMIT. When tables, fields or views changed, other records may match although nobody edited them. They become members silently.
   * Changes of records do nothing here: whoever puts the parts together calls `round` for them.
   */
  onCommit({ baseId, events, schemaChanged, rebuilt, converted }: Pick<Commit, 'baseId' | 'events' | 'schemaChanged' | 'rebuilt' | 'converted'>): void {
    // New options come with events of records, and nothing matches differently because of them.
    if (this.#isSwitching || !schemaChanged || (!rebuilt && events.length > 0)) return;
    const known = this.#known.get(baseId);
    const filled = this.#in(baseId, (stage, session) => {
      const other = this.#each(session.automations, (automation) => {
        const filter = session.conditions.toBegin(automation.definition.trigger);
        if (filter === undefined) return [];
        const { text, tables } = basisOf(stage.schema, automation.definition.trigger.tableId, filter);
        return known?.get(automation.id)?.basis !== text || converted.some((id) => tables.has(id)) ? [automation] : [];
      });
      return this.#refill(stage, session, other);
    });
    // A base that comes back from the trash starts anew.
    if (filled) this.#remember(baseId, filled); else this.#known.delete(baseId);
  }

  /** Silently, and the base owes nothing any more. A fault with one automation leaves its members as they are, and the others get theirs. */
  #refill(stage: Linking, session: Session, automations: readonly TableAutomation[]): [AutomationId, Known][] {
    if (automations.length > 0) session.readEvents();
    const filled = this.#each(automations, (automation) => this.#fill(stage, session, [automation]));
    refillDone(this.#options.store.db, stage.schema.id);
    return filled;
  }
  /** The work for each of them. After a fault in the program with one, the others go on. */
  #each<T>(automations: readonly TableAutomation[], work: (automation: TableAutomation) => T[]): T[] {
    return automations.flatMap((automation) => {
      try { return work(automation); } catch (error) {
        if (isFromDatabase(error)) throw error;
        this.#options.onFault(error);
        return [];
      }
    });
  }

  /** Conditions such as "is before today", after midnight in their own zone. Formulas with TODAY() and NOW() come as events. Call it every few minutes. */
  async clockRound(nowMs: number): Promise<void> {
    await this.round();
    const { store } = this.#options;
    for (const baseId of liveBases(store.db)) {
      if (this.#isStopped) return;
      const due = this.#in(baseId, (_, session) => this.#due(session, baseId, nowMs).map(({ automation }) => automation.id)) ?? [];
      for (const id of due) await this.#compare(baseId, id, nowMs);
    }
  }
  async #compare(baseId: Id<'base'>, id: AutomationId, nowMs: number): Promise<void> {
    const turns = new Turns();
    // Only once it is their turn: many automations with a large table each would be a lot at once.
    let left: Id<'record'>[] | null = null;
    let isDone = false;
    while (!isDone) {
      await turns.next();
      if (this.#isStopped) return;
      // It can be switched off or changed during the pause.
      isDone = this.#in(baseId, (stage, session) => {
        session.readEvents();
        const automation = session.automations.find((one) => one.id === id);
        const filter = automation && session.conditions.toBegin(automation.definition.trigger);
        if (!automation || !filter) return true;
        left ??= session.recordIds(automation);
        session.compare(automation, filter, left, Math.max(nowMs, stage.nowMs), () => turns.due());
        return left.length === 0;
      }) ?? true;
    }
    const known = this.#known.get(baseId)?.get(id);
    if (known) known.comparedMs = nowMs;
  }

  #session(stage: Linking): Session {
    const { store, limits, address, onFault } = this.#options;
    return new Session(stage, { limits: limits(), address: address(), onFault, onFailed: (run) => { alertOwners(store, run); } });
  }
  /** null: the base is in the trash. */
  #in<T>(baseId: Id<'base'>, work: (stage: Linking, session: Session) => T): T | null {
    const { store } = this.#options;
    return inBaseAlone(store, baseId, (stage) => {
      if (stage) return work(stage, this.#session(stage));
      dropWaiting(store.db, baseId);
      return null;
    });
  }
  #due({ automations, conditions }: Session, baseId: Id<'base'>, nowMs: number): { automation: TableAutomation; filter: FilterGroup }[] {
    return this.#each(automations, (automation) => {
      const filter = conditions.toBegin(automation.definition.trigger);
      if (!filter) return [];
      const since = this.#known.get(baseId)?.get(automation.id)?.comparedMs ?? null;
      return (since === null ? dependsOnTime(filter) : isNewDay(filter, since, nowMs)) ? [{ automation, filter }] : [];
    });
  }
  #catchUp(stage: Linking, session: Session): void {
    session.readEvents();
    for (const { automation, filter } of this.#due(session, stage.schema.id, stage.nowMs)) session.compare(automation, filter, session.recordIds(automation), stage.nowMs);
  }
  /** What has to be remembered once this is saved. */
  #fill(stage: Linking, session: Session, automations: readonly TableAutomation[]): [AutomationId, Known][] {
    return automations.map((automation) => {
      session.fill(automation);
      return [automation.id, this.#knownOf(stage, session, automation, stage.nowMs)];
    });
  }
  #knownOf({ schema }: Linking, { conditions }: Session, { definition: { trigger } }: TableAutomation, comparedMs: number | null): Known {
    return { basis: basisOf(schema, trigger.tableId, conditions.toBegin(trigger) ?? null).text, comparedMs };
  }
  #remember(baseId: Id<'base'>, all: readonly [AutomationId, Known][]): void { this.#known.set(baseId, new Map([...this.#known.get(baseId) ?? [], ...all])); }
  /** Once after the start: the stored members belong to the conditions as they are now, unless the server stopped between a change of fields and the refill. */
  #lookAround(): void {
    const { db } = this.#options.store;
    for (const baseId of liveBases(db)) {
      const found = this.#in(baseId, (stage, session) => {
        if (isRefillOwed(db, baseId)) return this.#refill(stage, session, session.automations.filter(({ definition }) => session.conditions.toBegin(definition.trigger) !== undefined));
        return this.#each(session.automations, (automation): [AutomationId, Known][] => [[automation.id, this.#knownOf(stage, session, automation, null)]]);
      });
      const known = this.#known.get(baseId);
      this.#remember(baseId, (found ?? []).filter(([id]) => !known?.has(id)));
    }
    this.#hasLooked = true;
  }
}
