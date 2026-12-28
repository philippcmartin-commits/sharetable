/**
 * Not a test. Times the matcher with a database in a real file: node packages/server/test/automations/measure.ts
 * 50,000 projects; 20 automations on the table.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id, Trigger } from '@sharetable/shared';
import { createRecords } from '../../src/data/records/write.ts';
import { inTransaction } from '../../src/db/open.ts';
import { options, p, t, tables } from '../records/fixture.ts';
import { all, DAY, day, matchingWorld, more } from './matching.ts';

const { projects, tasks } = tables;
const folder = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const w = matchingWorld({ file: join(folder, 'measure.db') });
inTransaction(w.db, () => {
  const add = w.db.prepare("INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, ?, ?, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')");
  for (let i = 1; i <= 50_000; i += 1) {
    const cells = { [p.name]: `Project number ${i}`, [p.status]: i % 2 ? options.done : options.open, [p.budget]: i, [more.due]: i % 3 ? '2026-12-25' : '2027-05-01' };
    add.run(newId('record'), projects, i, JSON.stringify(cells));
  }
  w.db.prepare('UPDATE tables SET next_number = 50001 WHERE id = ?').run(projects);
});
const ms = (from: number) => `${(performance.now() - from).toFixed(1)} ms`;
async function time(what: string, work: () => unknown): Promise<void> {
  // The longest time in which nobody else got a turn.
  let [last, longest, isRunning] = [performance.now(), 0, true];
  const tick = (): void => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (isRunning) setImmediate(tick);
  };
  setImmediate(tick);
  const start = performance.now();
  await work();
  const took = ms(start);
  await new Promise((resolve) => { setImmediate(resolve); });
  isRunning = false;
  console.log(`${what}: ${took}, longest wait of others ${longest.toFixed(0)} ms`);
}
const paste = (tableId: Id<'table'>, fieldId: Id<'field'>, more: Record<string, unknown> = {}) =>
  createRecords(w.store, w.full, { tableId, records: Array.from({ length: 40 }, (_, i) => ({ fields: { [fieldId]: `Row ${i}`, ...more } })) });
const matches = (status: Id<'option'>): Trigger => ({ type: 'recordMatches', tableId: projects, filter: all({ fieldId: p.status, operator: 'is', value: status }, { fieldId: p.name, operator: 'contains', value: 'row' }) });

await time('first read of the table into memory', () => w.store.read(projects, (stage) => stage.record(projects, newId('record'))));
let filled: Id<'automation'> | null = null;
await time('switch on, 25,000 of 50,000 match', () => { filled = w.on({ type: 'recordMatches', tableId: projects, filter: all({ fieldId: p.status, operator: 'is', value: options.done }) }); });
await time('publish it again', () => { w.publish(filled!, { type: 'recordMatches', tableId: projects, filter: all({ fieldId: p.status, operator: 'is', value: options.done }) }); });
await time('publish it with a condition that all 50,000 match', () => { w.publish(filled!, { type: 'recordEntersView', tableId: projects, viewId: w.view(null) }); });
w.set(filled!, 'off');

for (let i = 0; i < 20; i += 1) w.on(i < 10 ? matches(options.done) : matches(options.open));
for (let i = 0; i < 3; i += 1) { paste(projects, p.name); await time('40 new records, 20 automations that look at them and none starts', () => w.matcher.round()); }
for (let i = 0; i < 3; i += 1) { paste(projects, p.name, { [p.status]: options.done }); await time('40 new records, 10 of 20 automations start for each (400 runs)', () => w.matcher.round()); }
paste(tasks, t.title);
await time('40 new records in a table without automations', () => w.matcher.round());

for (const row of w.db.prepare("SELECT id FROM automations WHERE state = 'on'").all()) w.set(row['id'] as Id<'automation'>, 'off');
const overdue = w.on({ type: 'recordMatches', tableId: projects, filter: all({ fieldId: more.due, operator: 'lt', value: day('today') }) });
await time('clock round without midnight', () => w.matcher.clockRound(w.now));
w.clock.ms += DAY;
await time('clock round after midnight, 33,333 of 50,000 begin to match and start', () => w.matcher.clockRound(w.now));
console.log(`${w.started(overdue).length} runs`);
w.db.close();
rmSync(folder, { recursive: true, force: true });
