import { AppError, isId } from '@toastable/shared';
import type { BodyOf, Id, RunSettings } from '@toastable/shared';
import { alertedBy } from '../data/automations/alerts.ts';
import { removeOldRuns, removeOldVersions } from '../data/automations/cleanUp.ts';
import { click, clickOnPage, runOfClick } from '../data/automations/clicks.ts';
import type { ButtonPlace, StartingButton } from '../data/automations/clicks.ts';
import type { Building } from '../data/automations/definitions.ts';
import { hasLive, newestRun, pausedAutomations, runsAfter } from '../data/automations/fresh.ts';
import type { FreshRun } from '../data/automations/fresh.ts';
import { runIn } from '../data/automations/history.ts';
import { inBase } from '../data/automations/inBase.ts';
import { apart } from '../data/automations/progress.ts';
import { storedAutomation } from '../data/automations/stored.ts';
import { heldAutomations } from '../data/backups/installation.ts';
import type { Gate } from '../data/gate.ts';
import type { Commit, RecordStore } from '../data/records/store.ts';
import type { AutomationPort } from '../data/structure/request.ts';
import { startAgain, startTest } from './asked.ts';
import { Matcher } from './matching/matcher.ts';
import { publish, removeAutomation, switchOnHeld, switchTo } from './publishing.ts';
import { Runner } from './running/runner.ts';
import { planAgain, scheduleRound, untilNext } from './schedule/rounds.ts';

type RunnerOptions = ConstructorParameters<typeof Runner>[0];
interface ServiceOptions extends Pick<RunnerOptions, 'createGate' | 'scripts' | 'sending'> {
  store: RecordStore; limits(): RunSettings;
  /** Where the app is reached, without a slash at the end. */ address(): string;
  /** A fault in the program, for the log. */ onError(error: unknown): void;
  /** Tells open screens. Called after it is saved. */
  tell: { automationsChanged(baseId: Id<'base'>): void; runsChanged(baseId: Id<'base'>, runs: { automationId: Id<'automation'>; runId: Id<'run'> }[]): void; inboxChanged(userId: Id<'user'>): void };
}
/** Runs read at once when others have to be told of them. */
const SLICE = 500;
/** More in one base are not named one by one. */
const NAMED = 50;

/** The automations of a server: decides after each commit what starts, keeps the times of schedules, runs what is in the queue and tells screens about it. */
export class AutomationService {
  readonly #options: ServiceOptions;
  readonly #matcher: Matcher;
  readonly #runner: Runner;
  #stopListening: (() => void) | null = null;
  #timer: NodeJS.Timeout | null = null;
  #round: Promise<void> | null = null;
  /** Everyone has been told of the runs up to this one. */ #toldUntil = 0;
  #paused = new Set<Id<'automation'>>();
  #isStopped = false;

  constructor(options: ServiceOptions) {
    this.#options = options;
    const { store, limits, address, onError, createGate, scripts, sending } = options;
    this.#matcher = new Matcher({ store, limits, address, onFault: onError });
    this.#runner = new Runner({
      store, limits, address: address as RunnerOptions['address'], onError, createGate, ...(scripts ? { scripts } : {}), ...(sending ? { sending } : {}),
      onRun: ({ baseId, automationId, id }) => { options.tell.runsChanged(baseId, [{ automationId, runId: id }]); this.#tellOwners([id]); },
      onProgress: ({ baseId, automationId, id }) => { options.tell.runsChanged(baseId, [{ automationId, runId: id }]); },
    });
  }

  /** What has to happen when tables and views change. */ get port(): AutomationPort { return this.#matcher; }
  /** Before tables and fields of this base change. */
  beforeStructure(baseId: Id<'base'>): void { if (hasLive(this.#options.store.db, baseId)) this.#matcher.finish(baseId); }

  /** Once, before the first request: goes on where the server stopped, and catches up on what was saved or planned meanwhile. */
  async start(): Promise<void> {
    const { store, onError } = this.#options;
    this.#toldUntil = newestRun(store.db);
    this.#paused = new Set(pausedAutomations(store.db).map(({ id }) => id));
    this.#runner.recover();
    this.#stopListening = store.onCommit((commit) => { this.#onCommit(commit); });
    try { await this.#matcher.round(); planAgain(store); } catch (error) { onError(error); }
    this.schedule();
    this.#look();
  }
  /** What runs reaches the end of its step and goes on after the next start. Call it before the database closes, after the last request. */
  async stop(): Promise<void> {
    this.#isStopped = true;
    this.#stopListening?.();
    if (this.#timer) clearTimeout(this.#timer);
    this.#matcher.stop();
    await Promise.all([this.#round?.catch(() => undefined), this.#runner.stop()]);
    await this.#options.scripts?.stop?.();
  }

  /** Every few minutes, after the formulas with NOW() and TODAY(): conditions that only the time changes. */
  async clockRound(): Promise<void> {
    await this.#matcher.clockRound(this.#options.store.nowMs);
    this.#look();
  }
  /** Adds the runs of schedules whose time has come, and sets the timer to the next one. */
  schedule(): void {
    const { store, limits, onError } = this.#options;
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#isStopped) return;
    let wait = 60_000;
    try {
      if (scheduleRound(store, limits(), onError)) this.#look();
      wait = untilNext(store.db, store.nowMs);
    } catch (error) { onError(error); }
    // Set by a request, the timer would otherwise belong to that request for ever.
    this.#timer = apart(() => setTimeout(() => { this.schedule(); }, wait));
    this.#timer.unref();
  }
  /** The setting `runHistoryDays`, and a clock that was wrong for a while. */
  async hourly(keepDays: number): Promise<void> {
    const { store } = this.#options;
    planAgain(store);
    this.schedule();
    await removeOldRuns(store.db, store.nowMs, keepDays);
    removeOldVersions(store.db, store.nowMs, keepDays);
  }

  /** Switching on looks at every record of the table and a test at one, so a large table is read with breaks before. */
  async publish(building: Building, id: Id<'automation'>, body: BodyOf<'publishAutomation'>): Promise<void> {
    await this.#tableOf(building, id);
    publish(this.#publishing, building, id, body);
    this.#afterSwitching(building.baseId);
  }
  async switchTo(building: Building, id: Id<'automation'>, on: boolean): Promise<void> {
    if (on) await this.#tableOf(building, id);
    switchTo(this.#publishing, building, id, on);
    this.#afterSwitching(building.baseId);
  }
  remove(building: Building, id: Id<'automation'>): void { removeAutomation(this.#publishing, building, id); this.#afterSwitching(building.baseId); }
  /** After a copy was restored: what was on in it is on again, from this moment. Records that match already start nothing, and times that have passed are skipped. */
  async switchOnHeld(): Promise<void> {
    const { store, onError } = this.#options;
    for (const [baseId, held] of Map.groupBy(heldAutomations(store.db), (one) => one.baseId)) {
      try { await switchOnHeld(this.#publishing, store, baseId, held.map(({ id }) => id)); } catch (error) { onError(error); }
      this.#afterSwitching(baseId);
    }
  }
  get #publishing(): Parameters<typeof publish>[0] { return { matcher: this.#matcher, schedule: () => { this.schedule(); } }; }
  #afterSwitching(baseId: Id<'base'>): void {
    this.schedule();
    this.#look();
    this.#options.tell.automationsChanged(baseId);
  }

  async #tableOf({ store, baseId }: Building, id: Id<'automation'>): Promise<void> {
    const { trigger } = storedAutomation(store.db, baseId, id).draft;
    if ('tableId' in trigger && isId('table', trigger.tableId)) await store.memory.ready(trigger.tableId);
  }

  async test(building: Building, id: Id<'automation'>, body: BodyOf<'testAutomation'>): Promise<Id<'run'>> {
    await this.#tableOf(building, id);
    return this.#started(startTest(this.#asking(building), id, body));
  }
  runAgain(building: Building, id: Id<'run'>): Id<'run'> { return this.#started(startAgain(this.#asking(building), id)); }
  #asking(building: Building): Parameters<typeof startTest>[0] { return { building, limits: this.#options.limits(), address: this.#options.address() }; }
  #started(id: Id<'run'>): Id<'run'> { this.#look(); return id; }

  /** It ends after the step it is in. What it did stays. */
  stopRun(baseId: Id<'base'>, id: Id<'run'>): void {
    const { store } = this.#options;
    const { status, automation_id: automationId } = runIn(store.db, baseId, id);
    if (status !== 'queued' && status !== 'running') throw new AppError('conflict', 'This run is over already');
    // One that is running can't be asked to go on again, so it is only stopped once the entry in the audit log is saved.
    inBase(store, baseId, () => { if (status === 'queued') this.#runner.stopRun(id); });
    if (status === 'running') this.#runner.stopRun(id); else this.#options.tell.runsChanged(baseId, [{ automationId: automationId as Id<'automation'>, runId: id }]);
  }

  /** Resolves when the click has become a run, which doesn't wait for the run itself. */
  async click(gate: Gate, place: ButtonPlace, button: Id<'field'> | StartingButton): Promise<Id<'run'>> {
    const { store, limits } = this.#options;
    await store.memory.ready(place.tableId);
    const clicked = typeof button === 'string' ? click(store, gate, place, button, limits()) : clickOnPage(store, gate, place, button, limits());
    await this.#read();
    const id = runOfClick(store.db, clicked);
    if (!id) throw new AppError('conflict', 'The automation of this button did not start. It may have been switched off or paused at this moment');
    return id;
  }

  #onCommit(commit: Commit): void {
    this.#matcher.onCommit(commit);
    // Before a change of the structure everything that waited has been read.
    if (commit.schemaChanged) this.#look();
    // Only then somebody waits for this table. Every other save ends here.
    if (commit.events.some((event) => event.after !== null)) void this.#read();
  }
  /** One round reads everything that was saved until it ends, so many saves share it. */
  async #read(): Promise<void> {
    const round = this.#matcher.round();
    if (round !== this.#round) {
      this.#round = round;
      round.then(() => { this.#look(); }).catch((error: unknown) => { this.#options.onError(error); });
    }
    await round.catch(() => undefined);
  }

  /** After anything that may have added runs or paused an automation. */
  #look(): void {
    if (this.#isStopped) return;
    const { store: { db }, tell } = this.#options;
    const found = new Map<Id<'base'>, FreshRun[]>();
    const failed: Id<'run'>[] = [];
    for (let runs = runsAfter(db, this.#toldUntil, SLICE); runs.length > 0; runs = runsAfter(db, this.#toldUntil, SLICE)) {
      for (const run of runs) {
        found.set(run.baseId, [...(found.get(run.baseId) ?? []).slice(0, NAMED), run]);
        if (run.hasFailed) failed.push(run.id);
      }
      this.#toldUntil = runs.at(-1)?.seq ?? this.#toldUntil;
    }
    for (const [baseId, runs] of found) tell.runsChanged(baseId, runs.length > NAMED ? [] : runs.map(({ automationId, id }) => ({ automationId, runId: id })));
    this.#tellOwners(failed);
    if (found.size > 0) this.#runner.wake();
    const paused = pausedAutomations(db);
    for (const { id, baseId } of paused) if (!this.#paused.has(id)) tell.automationsChanged(baseId);
    this.#paused = new Set(paused.map(({ id }) => id));
  }
  /** The number of unread notifications, for those who have an alert about one of these. */
  #tellOwners(runs: readonly Id<'run'>[]): void {
    if (runs.length > 0) for (const userId of alertedBy(this.#options.store.db, runs)) this.#options.tell.inboxChanged(userId);
  }
}
