import { DEFAULT_RUN_SETTINGS, newId } from '@sharetable/shared';
import type { AutomationDefinition, Expression, Id, RunSettings, RunStep, Step, TriggerData } from '@sharetable/shared';
import { createAccessService } from '../../src/access/service.ts';
import { Runner } from '../../src/automation/running/runner.ts';
import type { ScriptRunner } from '../../src/automation/running/scripts.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { enqueue } from '../../src/data/automations/queue.ts';
import type { NewRun } from '../../src/data/automations/queue.ts';
import { stepsOf } from '../../src/data/automations/results.ts';
import type { Row } from '../../src/data/memory/statements.ts';
import type { RecordStore } from '../../src/data/records/store.ts';
import { tables, users } from '../records/fixture.ts';
import { automationWorld } from './world.ts';
import type { AutomationWorld } from './world.ts';

/** A short way to write settings of steps. */
export const say = (value: Extract<Expression, { k: 'value' }>['value']): Expression => ({ k: 'value', value });
export const from = (source: 'trigger' | Id<'step'>, ...path: string[]): Expression => ({ k: 'ref', from: source, path });
export const item = (loop: Id<'step'>, ...path: string[]): Expression => ({ k: 'item', loop, path });
export const text = (...parts: (Expression | string)[]): Expression => ({ k: 'text', parts: parts.map((part) => (typeof part === 'string' ? say(part) : part)) });
export const call = (fn: Extract<Expression, { k: 'call' }>['fn'], ...args: (Expression | string)[]): Expression => ({ k: 'call', fn, args: args.map((arg) => (typeof arg === 'string' ? say(arg) : arg)) });

type Plain<T> = T extends { type: infer K; id: string; description: string } ? Omit<T, 'id' | 'description' | 'type'> & { type: K } : never;
/** A step without what doesn't matter. */
export const step = (rest: Plain<Step>, id = newId('step'), description = ''): Step => ({ id, description, ...rest }) as Step;
export const create = (tableId: Id<'table'>, fields: Extract<Step, { type: 'createRecord' }>['fields'], more: Partial<Extract<Step, { type: 'createRecord' }>> = {}): Step =>
  step({ type: 'createRecord', tableId, fields, uniqueBy: [], whenExists: 'addOnly', ...more });
export const update = (tableId: Id<'table'>, recordId: Expression, fields: Extract<Step, { type: 'updateRecord' }>['fields']): Step => step({ type: 'updateRecord', tableId, recordId, fields });
/** A script step. */
export const script = (code: string, more: Partial<Extract<Step, { type: 'runScript' }>> = {}): Extract<Step, { type: 'runScript' }> =>
  ({ id: newId('step'), description: '', type: 'runScript', code, inputs: {}, secretNames: [], outputs: [], ...more });

export interface RunWorld extends AutomationWorld {
  runner: Runner;
  /** An automation with these steps. */ steps(steps: Step[], more?: Parameters<AutomationWorld['automation']>[2]): Id<'automation'>;
  add(automationId: Id<'automation'>, run?: Partial<NewRun>): Id<'run'>;
  /** Until the queue is empty and nothing runs. */ settled(): Promise<void>;
  /** One run of these steps, from the start to the end. */ go(steps: Step[], trigger?: TriggerData, run?: Partial<NewRun>): Promise<{ id: Id<'run'>; status: string; error: string | null; steps: RunStep[] }>;
  result(id: Id<'run'>): { id: Id<'run'>; status: string; error: string | null; steps: RunStep[] };
}
interface Options { scripts?: ScriptRunner; limits?: Partial<RunSettings> }
export function runnerFor(store: RecordStore, errors: unknown[], { scripts, limits }: Options = {}): Runner {
  const { createGate } = createAccessService({ store: createAccessStore(store.db), recordMatches: () => false });
  return new Runner({ store, createGate, address: () => 'http://localhost', limits: () => ({ ...DEFAULT_RUN_SETTINGS, ...limits }), onError: (error) => errors.push(error), ...(scripts ? { scripts } : {}) });
}
export const nextTurn = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve); });
export const definition = (steps: Step[]): AutomationDefinition => ({ trigger: { type: 'recordCreated', tableId: tables.projects }, steps });

export function runWorld(options: Options & Parameters<typeof automationWorld>[0] = {}): RunWorld {
  const w = automationWorld(options);
  const runner = runnerFor(w.store, w.errors, options);
  let key = 0;
  const own: RunWorld = Object.assign(w, {
    runner,
    steps: (steps: Step[], more?: Parameters<AutomationWorld['automation']>[2]) => w.automation('A', definition(steps), more),
    add(automationId: Id<'automation'>, run: Partial<NewRun> = {}) {
      const queued = enqueue(w.db, w.clock.ms, { ...DEFAULT_RUN_SETTINGS, ...options.limits }, { automationId, version: 1, startKey: `person:${key += 1}`, trigger: {}, cause: { userId: users.ada, via: 'app' }, ...run });
      if (!queued) throw new Error('Not queued');
      return queued.id;
    },
    settled: () => settled(w.db),
    async go(steps: Step[], trigger: TriggerData = {}, run: Partial<NewRun> = {}) {
      const id = own.add(own.steps(steps), { trigger, ...run });
      runner.wake();
      await own.settled();
      return own.result(id);
    },
    result(id: Id<'run'>) {
      const row = w.db.prepare('SELECT status, error FROM runs WHERE id = ?').get(id) as Row;
      return { id, status: String(row['status']), error: row['error'] as string | null, steps: stepsOf(w.db, id) };
    },
  });
  return own;
}
export async function settled(db: RecordStore['db']): Promise<void> {
  const waits = db.prepare("SELECT 1 FROM runs WHERE status IN ('queued', 'running')");
  for (let turns = 0; waits.get() !== undefined; turns += 1) {
    if (turns > 100_000) throw new Error('The queue never gets empty');
    await nextTurn();
  }
}
