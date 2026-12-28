import type { Cause, FilterGroup, Id, RunSettings, TriggerData } from '@sharetable/shared';
import { fillMembers, joins, leaves, newestSeq } from '../../data/automations/members.ts';
import { enqueue } from '../../data/automations/queue.ts';
import type { NewRun, StartKey } from '../../data/automations/queue.ts';
import { liveAutomations } from '../../data/automations/rows.ts';
import type { LiveAutomation } from '../../data/automations/rows.ts';
import { eventIsRead, nextWaiting } from '../../data/automations/waiting.ts';
import type { WaitingEvent } from '../../data/automations/waiting.ts';
import type { Linking } from '../../data/memory/stage.ts';
import { Conditions } from './conditions.ts';
import { isKnownBefore, momentAfter, momentBefore, momentNow } from './moments.ts';
import type { Moment } from './moments.ts';
import { snapshotOf } from './snapshot.ts';
import { startsWith } from './triggers.ts';
import type { TableTrigger } from './triggers.ts';

export type TableAutomation = LiveAutomation & { definition: { trigger: TableTrigger } };
const isOnTable = (automation: LiveAutomation): automation is TableAutomation => automation.definition.trigger.type !== 'schedule';
const tableAutomations = (stage: Pick<Linking, 'db' | 'schema'>): TableAutomation[] => liveAutomations(stage.db, stage.schema.id).filter(isOnTable);

const FAULT = 'ShareTable could not work out whether this should start, because of a fault in the program. The log on the server says more.';
/** With the database itself nothing can be saved. Any other fault concerns one automation only, and the others go on. */
export const isFromDatabase = (error: unknown): boolean => error instanceof Error && 'errcode' in error;
interface Surroundings { limits: RunSettings; address: string; onFault: (error: unknown) => void; /** A run that is over before it began, inside the transaction. */ onFailed: (run: Id<'run'>) => void }
/** The work inside one transaction, on one base. What is on, and which conditions hold, is read once: make a new one after a change of either. */
export class Session {
  readonly automations: readonly TableAutomation[];
  readonly conditions: Conditions;
  readonly #stage: Linking;
  readonly #limits: RunSettings;
  readonly #address: string;
  readonly #onFault: (error: unknown) => void;
  readonly #onFailed: (run: Id<'run'>) => void;
  readonly #byTable: ReadonlyMap<Id<'table'>, TableAutomation[]>;

  constructor(stage: Linking, { limits, address, onFault, onFailed }: Surroundings) {
    this.#stage = stage; this.#limits = limits; this.#address = address; this.#onFault = onFault; this.#onFailed = onFailed;
    this.automations = tableAutomations(stage);
    this.#byTable = Map.groupBy(this.automations, ({ definition }) => definition.trigger.tableId);
    this.conditions = new Conditions(stage);
  }

  /** Reads waiting events, oldest first, until none is left or `isTime` says so. At least one. */
  readEvents(isTime: () => boolean = () => false): void {
    const { db, schema } = this.#stage;
    for (let event = nextWaiting(db, schema.id); event; event = nextWaiting(db, schema.id)) {
      this.#read(event);
      eventIsRead(db, event);
      if (isTime()) return;
    }
  }

  #read(event: WaitingEvent): void {
    const after = momentAfter(event);
    let trigger: TriggerData | undefined;
    for (const automation of this.#byTable.get(event.tableId) ?? []) {
      if (event.seq <= automation.activeFromSeq) continue;
      const startKey = `event:${event.seq}` as const;
      try {
        if (!this.#starts(automation, event, after)) continue;
        trigger ??= snapshotOf(this.#stage, this.#address, after, event);
        this.#start(automation, startKey, event.recordId, trigger, event.cause, event.seq);
      } catch (error) {
        if (isFromDatabase(error)) throw error;
        this.#onFault(error);
        const { recordId, seq: eventSeq, cause } = event;
        this.#add({ automationId: automation.id, version: automation.version, startKey, recordId, eventSeq, trigger: { id: recordId }, cause, failed: FAULT });
      }
    }
  }
  #starts(automation: TableAutomation, event: WaitingEvent, after: Moment): boolean {
    const { conditions } = this;
    return startsWith(automation.definition.trigger, event, {
      automationId: automation.id,
      fits: (filter) => conditions.fits(filter, after),
      fitted: (filter, fieldId) => isKnownBefore(event, fieldId) && conditions.fits(filter, momentBefore(this.#stage, event)),
      isInView: (tableId, viewId) => { const filter = conditions.ofView(tableId, viewId); return filter !== null && conditions.fits(filter, after); },
      begins: () => this.#begins(automation, event, after),
    });
  }
  #begins({ id, definition }: TableAutomation, { kind, recordId, seq }: WaitingEvent, after: Moment): boolean {
    // A click, a comment or a reaction changes nothing at the record.
    if (kind === 'buttonClicked' || kind === 'commentCreated' || kind === 'reactionAdded') return false;
    const filter = this.conditions.toBegin(definition.trigger);
    const isNew = kind !== 'recordDeleted' && filter && this.conditions.fits(filter, after) ? joins(this.#stage.db, id, recordId, seq) : (leaves(this.#stage.db, id, recordId), false);
    // Coming back from the trash is no beginning (decision 004).
    return isNew && kind !== 'recordRestored';
  }
  #start({ id: automationId, version }: TableAutomation, startKey: StartKey, recordId: Id<'record'>, trigger: TriggerData, cause: Cause, eventSeq?: number): void {
    this.#add({ automationId, version, startKey, recordId, trigger, cause, ...(eventSeq === undefined ? {} : { eventSeq }) });
  }
  #add(run: NewRun): void {
    const added = enqueue(this.#stage.db, this.#stage.nowMs, this.#limits, run);
    if (added?.status === 'failed' || added?.status === 'stoppedLoop') this.#onFailed(added.id);
  }

  /** Every record that fits now is a member, and nothing starts. */
  fill(automation: TableAutomation): void {
    const { trigger } = automation.definition;
    const filter = this.conditions.toBegin(trigger);
    const fitting: Id<'record'>[] = [];
    if (filter) for (const record of this.#stage.records(trigger.tableId)) if (this.conditions.fits(filter, momentNow(this.#stage, record, this.#stage.nowMs))) fitting.push(record.id);
    fillMembers(this.#stage.db, automation.id, fitting);
  }

  /** For `compare`, which takes them from the end: the oldest record comes last. */
  recordIds(automation: TableAutomation): Id<'record'>[] { return Array.from(this.#stage.records(automation.definition.trigger.tableId), (record) => record.id).reverse(); }
  /** Looks again at these records because time has passed. Read the events first. Takes from `ids` what is done and stops when `isTime` says so. A fault is written down once a day, and nothing is left to do. */
  compare(automation: TableAutomation, filter: FilterGroup, ids: Id<'record'>[], atMs: number, isTime?: () => boolean): void {
    try { this.#compare(automation, filter, ids, atMs, isTime); } catch (error) {
      if (isFromDatabase(error)) throw error;
      this.#onFault(error);
      ids.length = 0;
      this.#add({ automationId: automation.id, version: automation.version, startKey: `fault:${new Date(atMs).toISOString().slice(0, 10)}`, trigger: {}, cause: { userId: null, via: 'clock' }, failed: FAULT });
    }
  }
  #compare(automation: TableAutomation, filter: FilterGroup, ids: Id<'record'>[], atMs: number, isTime: () => boolean = () => false): void {
    const { db } = this.#stage;
    const seq = newestSeq(db);
    for (let id = ids.pop(); id; id = isTime() ? undefined : ids.pop()) {
      const record = this.#stage.record(automation.definition.trigger.tableId, id);
      if (!record) continue;
      const now = momentNow(this.#stage, record, atMs);
      if (!this.conditions.fits(filter, now)) leaves(db, automation.id, id);
      else if (joins(db, automation.id, id, seq)) this.#start(automation, `clock:${new Date(atMs).toISOString()}:${id}`, id, snapshotOf(this.#stage, this.#address, now, null), { userId: null, via: 'clock' });
    }
  }
}
