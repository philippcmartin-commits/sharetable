/**
 * Not a test. How long a script holds up the server: node packages/server/test/scripts/measure.ts
 * A table of 50,000 records. Each case shows the longest times in which nobody else had a turn, and how much the memory of the server grew.
 */
import { DEFAULT_RUN_SETTINGS, DEFAULT_SCRIPT_LIMITS, newId } from '@sharetable/shared';
import type { AutomationDefinition } from '@sharetable/shared';
import { runnerCommand } from '../../../script-runner/src/index.ts';
import { createAccessService } from '../../src/access/service.ts';
import { Scripts } from '../../src/automation/scripts/service.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { enqueue } from '../../src/data/automations/queue.ts';
import type { FileFolder } from '../../src/data/files/folder.ts';
import { createRecords } from '../../src/data/records/write.ts';
import { Base, formula, ids, number, user } from '../calculation/base.ts';
import { nextTurn, runnerFor, step } from '../automations/running.ts';
import { standInCommand } from './command.ts';

const [tasks, log] = [newId('table'), newId('table')];
const f = ids('title', 'notes', 'amount', 'twice', 'entry');
const base = new Base({ [tasks]: { [f.title]: ['text'], [f.notes]: ['text'], [f.amount]: number, [f.twice]: formula(`{${f.amount}} * 2`) }, [log]: { [f.entry]: ['text'] } });
for (let part = 0; part < 500; part += 1) createRecords(base.store, base.gate, { tableId: tasks, records: Array.from({ length: 100 }, (_, nr) => ({ fields: { [f.title]: `Task ${part * 100 + nr}`, [f.notes]: 'An invented note. '.repeat(10), [f.amount]: nr } })) });

/** The last case is for the real runner, the others need the stand-in. */
let isReal = false;
const errors: unknown[] = [];
const { createGate } = createAccessService({ store: createAccessStore(base.db), recordMatches: () => false });
const scripts = new Scripts({
  store: base.store, files: undefined as unknown as FileFolder, createGate: (actor) => createGate(actor, { via: 'base' }, 'automation'), address: () => 'http://localhost', limits: () => DEFAULT_SCRIPT_LIMITS,
  parallel: () => 4, command: (memoryMb) => (isReal ? runnerCommand(memoryMb) : standInCommand()), readSecrets: () => ({}), allowedHosts: () => [], onError: (error) => errors.push(error),
});
const runner = runnerFor(base.store, errors, { scripts });
let key = 0;
function add(code: string): void {
  const id = newId('automation');
  const definition = JSON.stringify({ trigger: { type: 'recordCreated', tableId: tasks }, steps: [step({ type: 'runScript', code, inputs: {}, secretNames: [], outputs: [] })] } satisfies AutomationDefinition);
  base.db.prepare("INSERT INTO automations (id, base_id, name, draft, live_version, state, parallel_runs, position, created_at) VALUES (?, ?, 'A', ?, 1, 'on', 1, 1, 't')").run(id, base.id, definition);
  base.db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, ?, 'published', 't')").run(id, definition);
  enqueue(base.db, base.clock.ms, DEFAULT_RUN_SETTINGS, { automationId: id, version: 1, startKey: `person:${key += 1}`, trigger: {}, cause: { userId: user, via: 'app' } });
}
async function measure(name: string, ...codes: string[]): Promise<void> {
  for (const code of codes) add(code);
  const waits = base.db.prepare("SELECT 1 FROM runs WHERE status IN ('queued', 'running')");
  const [begin, memory] = [performance.now(), process.memoryUsage().rss];
  const times: number[] = [];
  let most = memory;
  runner.wake();
  for (let nr = 0, before = performance.now(); nr % 50 !== 0 || waits.get() !== undefined; nr += 1, before = performance.now()) {
    await nextTurn();
    times.push(performance.now() - before);
    if (nr % 500 === 0) most = Math.max(most, process.memoryUsage().rss);
  }
  times.sort((a, b) => b - a);
  const bad = base.db.prepare("SELECT error FROM runs WHERE status <> 'succeeded'").all().map((row) => row['error']);
  console.log(`${name.padEnd(44)} ${(performance.now() - begin).toFixed(0).padStart(6)} ms, longest ${times.slice(0, 3).map((ms) => ms.toFixed(1)).join(' / ')} ms, over 15 ms: ${times.filter((ms) => ms > 15).length}, memory +${((most - memory) / 1e6).toFixed(0)} MB${bad.length > 0 ? `, not succeeded: ${bad.join()}` : ''}`);
}
const all = JSON.stringify([f.title, f.notes, f.amount, f.twice]);
const read = (more = '') => `const found = await select({ tableId: "${tasks}", fieldIds: ${all}${more} }); if (found.length < 49_000) throw new Error("Only " + found.length);`;
await measure('nothing but a line in the console', 'log("x")');
await measure('read 50,000 records', read());
await measure('the same, sorted by a text', read(`, sorts: [{ fieldId: "${f.title}", direction: "desc" }]`));
await measure('the same, four scripts side by side', ...Array.from({ length: 4 }, () => read()));
await measure('create 5,000 records in parts of 50', `for (let nr = 0; nr < 100; nr += 1) await call("createRecords", { tableId: "${log}", records: Array(50).fill({ "${f.entry}": "x" }) });`);
await measure('a flood in the console', 'const many = (JSON.stringify({ type: "log", level: "log", text: "x".repeat(300) }) + "\\n").repeat(1000); for (let nr = 0; nr < 90; nr += 1) await raw(many);');
await measure('one call of 11 MB that is refused', 'await call("fetch", { url: "x", method: "POST", headers: [], bodyBase64: "A".repeat(11_000_000), redirect: "follow" }).catch(() => undefined);');
isReal = true;
await measure('one after the stand-ins, which starts the runner', '');
await measure('read 50,000 records with the real runner', `const { records } = await base.getTable("${tasks}").selectRecordsAsync({ fields: ${all} }); if (records.length < 49_000) throw new Error("Only " + records.length);`);
if (errors.length > 0) console.error(errors);
await scripts.stop();
