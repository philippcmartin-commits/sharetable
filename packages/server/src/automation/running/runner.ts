import type { Actor, Cause, Door, Id, RunSettings } from '@sharetable/shared';
import { apart, dropQueued, endRun, nextRun, putBackRunning, startRun, waitingAutomations } from '../../data/automations/progress.ts';
import type { Gate } from '../../data/gate.ts';
import { sendsNothing } from './mailStep.ts';
import type { Sending } from './mailStep.ts';
import { STOPPED_BY_HAND, carryOut } from './run.ts';
import type { StopReason } from './run.ts';
import { noScripts } from './scripts.ts';
import type { ScriptRunner } from './scripts.ts';
import type { Tools } from './steps.ts';
import { SharedTurns } from './turns.ts';

interface RunnerOptions extends Pick<Tools, 'store' | 'address' | 'onError'> {
  /** Of the access service. */ createGate(actor: Actor, door: Door, via: Cause['via']): Gate;
  /** Asked each time, because they are settings. */ limits(): RunSettings;
  /** After a run has started or is over, and that is saved. */ onRun?(run: { baseId: Id<'base'>; automationId: Id<'automation'>; id: Id<'run'> }): void;
  /** While it goes on, now and then: a script has written something. */ onProgress?: Tools['onProgress'];
  /** Without it a script step fails and says so. */ scripts?: ScriptRunner; /** Without it a step can't send emails and says so. */ sending?: Sending;
}
interface Active { recordId: Id<'record'> | null; stop: AbortController; over: Promise<void> }

/**
 * Takes runs from the queue. Different automations run side by side; those of one automation follow each other in the order of the queue,
 * unless it allows more at once. Two runs of one automation for the same record never overlap.
 */
export class Runner {
  readonly #options: RunnerOptions;
  readonly #tools: Tools;
  readonly #active = new Map<Id<'automation'>, Map<Id<'run'>, Active>>();
  #isPlanned = false;
  #isStopped = false;

  constructor(options: RunnerOptions) {
    this.#options = options;
    this.#tools = { ...options, createGate: (actor) => options.createGate(actor, { via: 'base' }, 'automation'), scripts: options.scripts ?? noScripts, sending: options.sending ?? sendsNothing, turns: new SharedTurns() };
  }

  /** There is something new in the queue. Returns at once, also from inside a transaction, and may be called too often. */
  wake(): void {
    if (this.#isPlanned || this.#isStopped) return;
    this.#isPlanned = true;
    apart(() => setImmediate(() => {
      this.#isPlanned = false;
      // A database that can't be written must not end the server. The next call tries again.
      try { this.#fill(); } catch (error) { this.#options.onError(error); }
    }));
  }
  /** Once at the start, before anything else runs: goes on with what was running when the server stopped. */
  recover(): void {
    putBackRunning(this.#options.store);
    this.wake();
  }
  /** Nothing new starts. Resolves when what runs has reached the end of its step; `recover` goes on from there after the next start. */
  async stop(): Promise<void> {
    this.#isStopped = true;
    const all = [...this.#active.values()].flatMap((runs) => [...runs.values()]);
    for (const { stop } of all) stop.abort('shutdown' satisfies StopReason);
    await Promise.all(all.map(({ over }) => over));
  }
  /** Ends one run after the step it is in, or takes it out of the queue. false: it is over already. */
  stopRun(id: Id<'run'>): boolean {
    for (const runs of this.#active.values()) {
      const active = runs.get(id);
      if (active) { active.stop.abort('person' satisfies StopReason); return true; }
    }
    return dropQueued(this.#options.store.db, this.#options.store.nowMs, id, STOPPED_BY_HAND);
  }

  #fill(): void {
    if (this.#isStopped) return;
    const { store, limits } = this.#options;
    const most = limits().parallelAutomations;
    for (const { id, parallelRuns } of waitingAutomations(store.db)) {
      const runs = this.#active.get(id) ?? new Map<Id<'run'>, Active>();
      if (runs.size === 0 && this.#active.size >= most) continue;
      while (runs.size < parallelRuns) {
        const next = nextRun(store.db, id, [...runs.values()].flatMap(({ recordId }) => recordId ?? []));
        if (!next) break;
        const run = startRun(store.db, store.nowMs, next.id);
        this.#options.onRun?.(run);
        const stop = new AbortController();
        this.#active.set(id, runs);
        runs.set(next.id, { recordId: next.recordId, stop, over: this.#carryOut(id, run, stop) });
      }
    }
  }
  async #carryOut(automationId: Id<'automation'>, run: ReturnType<typeof startRun>, { signal }: AbortController): Promise<void> {
    const { store, onError, onRun } = this.#options;
    let isFine = false;
    try {
      // The first step waits its turn like every other one, so starting many runs takes nobody's time.
      await this.#tools.turns.next();
      const ending = await carryOut(run, this.#tools, signal);
      if (ending) { endRun(store, run.id, ending); onRun?.(run); }
      isFine = true;
    } catch (error) { onError(error); }
    const runs = this.#active.get(automationId);
    runs?.delete(run.id);
    if (runs?.size === 0) this.#active.delete(automationId);
    if (isFine) this.wake();
  }
}
