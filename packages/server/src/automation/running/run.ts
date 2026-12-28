import type { Actor, Expression, Id, Step } from '@sharetable/shared';
import type { Ending, StartedRun } from '../../data/automations/progress.ts';
import { before, outputOf, saveConsole, saveStep } from '../../data/automations/results.ts';
import type { StepResult } from '../../data/automations/results.ts';
import { isByStranger } from '../../data/automations/sent.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { Halt, StepFailure, StepOver, explain, missing } from './failures.ts';
import { STEPS } from './steps.ts';
import type { Doing, Result, Tools } from './steps.ts';
import { evaluate, listOf } from './values.ts';
import type { Scope } from './values.ts';

/** Why a run is asked to stop: a person wants it, or the server ends and the run goes on after the next start. */
export type StopReason = 'person' | 'shutdown';
export const STOPPED_BY_HAND = 'Somebody has stopped this run. What it did before stays.';

/** Carries out the steps of a run. null: it stopped in the middle because the server stops, and stays as it is. */
export async function carryOut(run: StartedRun, tools: Tools, signal: AbortSignal): Promise<Ending | null> {
  try {
    if (run.deleted) throw new StepFailure('The automation was deleted before this run could start.');
    const walk = new Walk(run, tools, signal);
    await (run.onlyStep === null ? walk.steps(run.definition.steps, '') : walk.only(run.onlyStep));
    return { status: 'succeeded', error: null };
  } catch (error) {
    if (error instanceof Halt) return (error.by ?? signal.reason) === 'person' ? { status: 'interrupted', error: STOPPED_BY_HAND } : null;
    if (error instanceof StepOver) return { status: 'failed', error: error.message };
    const { message, internal } = explain(error, () => undefined);
    if (internal) tools.onError(error);
    return { status: 'failed', error: message };
  }
}

interface Place { step: Step; path: string }
class Walk {
  readonly #run: StartedRun;
  readonly #tools: Tools;
  readonly #signal: AbortSignal;
  readonly #actor: Extract<Actor, { kind: 'automation' }>;
  readonly #outputs = new Map<string, unknown>();
  readonly #items = new Map<string, unknown>();
  readonly #lists = new Map<string, Expression>();
  readonly #scope: Scope;
  /** Counts the steps in the order in which they come, also those that were done before a restart. So it is the same each time. */
  #position = 0;

  constructor(run: StartedRun, tools: Tools, signal: AbortSignal) {
    this.#run = run; this.#tools = tools; this.#signal = signal;
    this.#actor = { kind: 'automation', automationId: run.automationId, runId: run.id, baseId: run.baseId, startedBy: run.cause.userId, depth: run.depth, ...(isByStranger(tools.store.db, run.cause) ? { byStranger: true } : {}) };
    const base = (): BaseSchema => {
      const schema = tools.store.memory.schema(run.baseId);
      if (!schema) throw new StepFailure('The base of this automation is in the trash.');
      return schema;
    };
    this.#scope = { trigger: run.trigger, steps: this.#outputs, items: this.#items, lists: this.#lists, startedMs: run.startedMs, get base() { return base(); }, missingField: (id) => missing(tools.store, 'field', id) };
  }

  /** One after the other. If one fails, the rest is written down as skipped. */
  async steps(level: readonly Step[], prefix: string): Promise<void> {
    for (const [index, step] of level.entries()) {
      try { await this.#one({ step, path: prefix + step.id }); } catch (error) {
        if (error instanceof StepOver) for (const later of level.slice(index + 1)) this.#write({ step: later, path: prefix + later.id }, this.#position++, { status: 'skipped', input: null, output: null });
        throw error;
      }
    }
  }

  /** The test of one step. What the steps before it returned comes from an earlier run, and a repeating group around it stands at its first item. */
  async only(id: Id<'step'>): Promise<void> {
    const way = wayTo(this.#run.definition.steps, id, '');
    const place = way?.at(-1);
    if (!way || !place) throw new StepFailure('This step is not in the automation any more.');
    await this.#one(place, () => {
      for (const { step, path, isAround } of way.slice(0, -1)) {
        if (isAround) { if (step.type === 'repeat') this.#standAtFirst(step); continue; }
        const earlier = this.#run.earlier && outputOf(this.#tools.store.db, this.#run.earlier, path);
        if (earlier === 'cut') throw new StepFailure('The result of a step before this one was too long to be kept. Test the whole automation first.');
        if (earlier) this.#outputs.set(step.id, earlier.output);
      }
    });
  }
  #standAtFirst(step: Extract<Step, { type: 'repeat' }>): void {
    const [first] = listOf(evaluate(step.items, this.#scope));
    if (first === undefined) throw new StepFailure('The list of the repeating group was empty in the last test, so there is no entry to test with.');
    this.#stand(step, first);
  }
  #stand(step: Extract<Step, { type: 'repeat' }>, item: unknown): void {
    this.#items.set(step.id, item);
    this.#lists.set(step.id, step.items);
  }

  async #one(place: Place, prepare?: () => void): Promise<void> {
    const { turns, store, onError } = this.#tools;
    const { step, path } = place;
    if (turns.due()) await turns.next();
    if (this.#signal.aborted) throw new Halt();
    const position = this.#position++;
    const { label, run, goOn } = handlerOf(step);
    const doing = this.#doing(place, position);
    const done = this.#run.resumed ? before(store.db, this.#run.id, path) : undefined;
    const nameOf = (message: string): string => `${step.description === '' ? label : `${label} (${step.description.slice(0, 100)})`}: ${message}`;
    // The server stopped after this step had failed and before the run was closed. It ends as it would have, and nothing is tried again. A group
    // with an output failed because of a step inside, which its message names already.
    if (done?.status === 'failed') throw new StepOver(done.output === null ? nameOf(done.error ?? '') : done.error ?? '');
    if (done?.status === 'interrupted') throw new Halt('person');
    if (done?.status === 'succeeded') {
      prepare?.();
      await goOn?.(step, doing, done.output as never);
      this.#outputs.set(step.id, done.output);
      return;
    }
    try {
      prepare?.();
      const { output, saved } = await run(step, doing);
      if (!saved) doing.save(output);
      this.#outputs.set(step.id, output);
    } catch (error) {
      const rest = { input: doing.input, output: doing.partly ?? null, ...(doing.console === undefined ? {} : { console: doing.console }) };
      if (error instanceof Halt || this.#signal.aborted) {
        if (this.#signal.reason === 'person' && doing.begun) this.#write(place, position, { status: 'interrupted', error: STOPPED_BY_HAND, ...rest }, doing.startedMs);
        throw error instanceof Halt ? error : new Halt();
      }
      // A choice of branches is saved as it is, whatever happens to the steps inside.
      if (error instanceof StepOver && doing.partly === undefined) throw error;
      const { message, internal } = error instanceof StepOver ? { message: error.message, internal: false } : explain(error, (id) => store.memory.schema(this.#run.baseId)?.fields.get(id));
      if (internal) onError(error);
      this.#write(place, position, { status: 'failed', error: message, ...rest }, doing.startedMs);
      throw error instanceof StepOver ? error : new StepOver(nameOf(message));
    }
  }

  #doing(place: Place, position: number): Doing & { begun: boolean; startedMs: number } {
    const { path } = place;
    const { store } = this.#tools;
    const [scope, startedMs] = [this.#scope, store.nowMs];
    const doing: Doing & { begun: boolean; startedMs: number } = {
      ...this.#tools, scope, run: this.#run, path, baseId: this.#run.baseId, actor: this.#actor, version: this.#run.version, signal: this.#signal, onlyFirst: this.#run.onlyStep !== null, startedMs,
      input: null, partly: undefined, console: undefined, begun: false,
      missing: (kind, id) => missing(store, kind, id),
      mustHaveTable(id) { if (!scope.base.tables.has(id)) throw missing(store, 'table', id); },
      fieldsOf: (tableId, ids) => ids.map((id) => {
        const field = scope.base.fields.get(id as Id<'field'>);
        if (field?.tableId !== tableId) throw missing(store, 'field', id);
        return field;
      }),
      save: (output) => { this.#write(place, position, { status: 'succeeded', input: doing.input, output, ...(doing.console === undefined ? {} : { console: doing.console }) }, startedMs); },
      begin: () => { doing.begun = true; this.#write(place, position, { status: 'running', input: doing.input, output: null }, startedMs); },
      showConsole: (text) => {
        doing.console = text;
        // Only to look at: the run goes on without it, and at the end the console is saved with the result.
        try { saveConsole(store.db, this.#run.id, path, text); this.#tools.onProgress?.(this.#run); } catch (error) { this.#tools.onError(error); }
      },
      walk: async (steps, item) => {
        if (item && place.step.type === 'repeat') this.#stand(place.step, item.value);
        await this.steps(steps, item ? `${path}/${item.index}/` : `${path}/`);
      },
    };
    return doing;
  }
  #write({ step, path }: Place, position: number, result: Pick<StepResult, 'status' | 'input' | 'output' | 'error' | 'console'>, startedMs = this.#tools.store.nowMs): void {
    saveStep(this.#tools.store.db, { runId: this.#run.id, path, stepId: step.id, position, startedMs, finishedMs: result.status === 'running' ? null : this.#tools.store.nowMs, ...result });
  }
}

/** The handler and the step belong together, which the types can't follow through the table. */
const handlerOf = (step: Step): { label: string; run(step: Step, doing: Doing): Promise<Result<Step['type']>> | Result<Step['type']>; goOn?(step: Step, doing: Doing, output: never): Promise<void> } =>
  STEPS[step.type] as never;

/** All steps that come before this one, the groups around it, and itself at the end. null: not here. */
function wayTo(level: readonly Step[], id: Id<'step'>, prefix: string): (Place & { isAround: boolean })[] | null {
  const before: (Place & { isAround: boolean })[] = [];
  for (const step of level) {
    const path = prefix + step.id;
    if (step.id === id) return [...before, { step, path, isAround: false }];
    const inside = step.type === 'repeat' ? wayTo(step.steps, id, `${path}/0/`) : step.type === 'conditional' ? step.branches.map((branch) => wayTo(branch.steps, id, `${path}/`)).find((way) => way !== null) : null;
    if (inside) return [...before, { step, path, isAround: true }, ...inside];
    before.push({ step, path, isAround: false });
  }
  return null;
}
