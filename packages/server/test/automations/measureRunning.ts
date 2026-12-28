/**
 * Not a test. How long automations hold up the server: node packages/server/test/automations/measureRunning.ts
 * A table of 10,000 records with formulas that are really calculated. Each case shows the longest times in which nobody else had a turn.
 */
import { DEFAULT_RUN_SETTINGS, newId } from '@sharetable/shared';
import type { AutomationDefinition, Id, Step } from '@sharetable/shared';
import { enqueue } from '../../src/data/automations/queue.ts';
import { createRecords } from '../../src/data/records/write.ts';
import { Base, count, formula, ids, link, number, user } from '../calculation/base.ts';
import { create, from, item, nextTurn, runnerFor, say, settled, step, text, update } from './running.ts';

const [projects, tasks] = [newId('table'), newId('table')];
const f = ids('project', 'tasks', 'count', 'title', 'amount', 'twice', 'link');
const base = new Base({
  [projects]: { [f.project]: ['text'], [f.tasks]: link(tasks, f.link, 'to'), [f.count]: count(f.tasks) },
  [tasks]: { [f.title]: ['text'], [f.amount]: number, [f.twice]: formula(`{${f.amount}} * 2`), [f.link]: link(projects, f.tasks, 'from', true) },
});
const project = base.add(projects, { [f.project]: 'P' });
const all: Id<'record'>[] = [];
for (let part = 0; part < 100; part += 1) {
  all.push(...createRecords(base.store, base.gate, { tableId: tasks, records: Array.from({ length: 100 }, (_, nr) => ({ fields: { [f.title]: `Task ${part * 100 + nr}`, [f.amount]: nr } })) }).records.map(({ id }) => id));
}

const errors: unknown[] = [];
const runner = runnerFor(base.store, errors);
let key = 0;
function add(steps: Step[], runs = 1): void {
  const id = newId('automation');
  const definition = JSON.stringify({ trigger: { type: 'recordCreated', tableId: tasks }, steps } satisfies AutomationDefinition);
  base.db.prepare("INSERT INTO automations (id, base_id, name, draft, live_version, state, parallel_runs, position, created_at) VALUES (?, ?, 'A', ?, 1, 'on', 1, 1, 't')").run(id, base.id, definition);
  base.db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, ?, 'published', 't')").run(id, definition);
  for (let run = 0; run < runs; run += 1) enqueue(base.db, base.clock.ms, DEFAULT_RUN_SETTINGS, { automationId: id, version: 1, startKey: `person:${key += 1}`, trigger: { id: all[key]! }, cause: { userId: user, via: 'app' } });
}
async function measure(name: string, prepare: () => void): Promise<void> {
  prepare();
  const begin = performance.now();
  const times: number[] = [];
  let isOver = false;
  runner.wake();
  void settled(base.db).then(() => { isOver = true; });
  for (let before = performance.now(); !isOver; before = performance.now()) { await nextTurn(); times.push(performance.now() - before); }
  times.sort((a, b) => b - a);
  const failed = Number(base.db.prepare("SELECT count(*) AS n FROM runs WHERE status <> 'succeeded'").get()?.['n']);
  console.log(`${name.padEnd(48)} ${(performance.now() - begin).toFixed(0).padStart(6)} ms, longest ${times.slice(0, 3).map((ms) => ms.toFixed(1)).join(' / ')} ms, not succeeded ${failed}`);
}
function updates(): Step[] {
  const loop = newId('step');
  const find = step({ type: 'findRecords', tableId: tasks, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: f.title, operator: 'contains', value: 'Task' }] } } });
  return [find, step({ type: 'repeat', items: from(find.id as Id<'step'>, 'records'), steps: [update(tasks, item(loop, 'id'), { [f.amount]: say(5), [f.title]: text(item(loop, 'cells', f.title), '!') })] }, loop)];
}
await measure('find 1,000 of 10,000 and update each', () => { add(updates()); });
await measure('the same, four automations side by side', () => { for (let nr = 0; nr < 4; nr += 1) add(updates()); });
await measure('1,000 runs with one update', () => { add([update(tasks, from('trigger', 'id'), { [f.amount]: say(1) })], 1000); });
await measure('1,000 runs that add a link to one record', () => { add([update(projects, say(project), { [f.tasks]: { add: from('trigger', 'id') } })], 1000); });
await measure('300 records with a unique key', () => {
  const loop = newId('step');
  add([step({ type: 'repeat', items: say(Array.from({ length: 300 }, (_, nr) => `K${nr}`)), steps: [create(tasks, { [f.title]: item(loop) }, { uniqueBy: [f.title] })] }, loop)]);
});
if (errors.length > 0) console.error(errors);
