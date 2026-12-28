/**
 * Not a test. Times a snapshot and its restore, or copies of a table and of fields: node --expose-gc packages/server/test/moving/measure.ts [records] [duplicate]
 * 50,000 records with 20 fields, linked to 1,000 clients (some with hundreds of links), with a lookup, a formula, and a rollup on the other side.
 */
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { LOG_THREAD } from '../../src/app/program.ts';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import { calculateAll } from '../../src/data/calculation/slices.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import { Moving } from '../../src/data/moving/moving.ts';
import { Progress } from '../../src/data/moving/progress.ts';
import { SnapshotFolder } from '../../src/data/moving/snapshots/folder.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { moveLogInThread } from '../../src/db/log.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const RECORDS = Number(process.argv[2] ?? 50_000), CLIENTS = 1000, at = '2026-12-01T00:00:00.000Z';
const root = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const db = openDatabase(join(root, 'data.db'));
const [ada, base, workspace, big, clients] = [newId('user'), newId('base'), newId('workspace'), newId('table'), newId('table')];
const many = (length: number): Id<'field'>[] => Array.from({ length }, () => newId('field'));
const [texts, numbers, [client, back, city, sum, total, clientName, clientCity]] = [many(9), many(7), many(7) as [Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>]];
let state = 7;
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const words = ['paint', 'House', 'garden, front', 'Über', 'roof 12', 'summer', 'north'];
const some = (): string => `${words[random(7)]} ${words[random(7)]} ${random(10_000)}`;
inTransaction(db, () => {
  db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, 'a@example.com', 'Ada', 'x', 'active', ?)").run(ada, at);
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  for (const [id, name, primary] of [[big, 'Projects', texts[0]!], [clients, 'Clients', clientName]] as const) db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, next_number, position, created_at) VALUES (?, ?, ?, ?, 100000, 1, ?)').run(id, base, name, primary, at);
  let position = 0;
  const field = (id: string, table: string, type: string, options: unknown = {}) => db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, table, `F ${position}`, type, JSON.stringify(options), position += 1, at);
  for (const id of texts) field(id, big, 'text');
  for (const id of numbers) field(id, big, 'number', { precision: 2, allowNegative: true });
  field(client, big, 'link', { tableId: clients, reverseFieldId: back, side: 'from', single: true });
  field(city, big, 'lookup', { linkFieldId: client, targetFieldId: clientCity, filter: null });
  field(sum, big, 'formula', { formula: `{${numbers[0]}} * 2 + {${numbers[1]}}`, result: 'number', timeZone: 'UTC' });
  for (const id of [clientName, clientCity]) field(id, clients, 'text');
  field(back, clients, 'link', { tableId: big, reverseFieldId: client, side: 'to', single: false });
  field(total, clients, 'rollup', { linkFieldId: back, targetFieldId: sum, filter: null, formula: 'SUM(values)', result: 'number', timeZone: 'UTC' });
  const record = db.prepare('INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?)');
  const link = db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  const people = Array.from({ length: CLIENTS }, () => newId('record'));
  people.forEach((id, index) => record.run(id, clients, index + 1, JSON.stringify({ [clientName]: `Client ${index}`, [clientCity]: some() }), at, at));
  for (let index = 1; index <= RECORDS; index += 1) {
    const id = newId('record');
    record.run(id, big, index, JSON.stringify(Object.fromEntries([...texts.map((one) => [one, some()]), ...numbers.map((one) => [one, random(100_000) / 100])])), at, at);
    // A few clients have very many.
    link.run(client, id, people[index % 10 === 0 ? 0 : random(CLIENTS)]!, index);
  }
});
const store = new RecordStore({ db, clock: Date.now, recalculate, maxRecordsInMemory: 1_000_000, onListenerError: (error) => { throw error; } });
await calculateAll(new RecordStore({ db, clock: Date.now, recalculate: () => undefined, maxRecordsInMemory: Infinity, onListenerError: () => undefined }), base, () => undefined, () => undefined);

const memory = (): number => process.memoryUsage().rss / 1e6;
/** Milliseconds of the processor. On a busy machine the rest is waiting. */ const cpu = (): number => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
/** Work of one kind with its time, the longest that anybody else had to wait in each phase, and the memory it took. */
async function timed(name: string, work: () => Promise<unknown>): Promise<void> {
  globalThis.gc?.();
  const [before, began] = [memory(), performance.now()];
  let [most, last, phase, since, used] = [before, began, 'start', began, cpu()];
  const waits = new Map<string, { wait: number; ms: number; cpu: number }>();
  let isOver = false;
  const tick = (): void => {
    const now = performance.now();
    const known = waits.get(phase) ?? { wait: 0, ms: 0, cpu: 0 };
    waits.set(phase, { wait: Math.max(known.wait, now - last), ms: known.ms + now - last, cpu: known.cpu + cpu() - used });
    [last, used] = [now, cpu()];
    most = Math.max(most, memory());
    if (!isOver) setImmediate(tick);
  };
  const { begin } = Progress.prototype;
  Progress.prototype.begin = function (next, count) { tick(); phase = next; since = performance.now(); begin.call(this, next, count); };
  setImmediate(tick);
  const result = await work();
  isOver = true;
  tick();
  Progress.prototype.begin = begin;
  console.log(`${name}: ${((performance.now() - began) / 1000).toFixed(1)} s, ${(most - before).toFixed(0)} MB more, result ${JSON.stringify(result)}, last phase ${(performance.now() - since).toFixed(0)} ms`);
  for (const [one, { wait, ms, cpu: own }] of waits) console.log(`   ${one.padEnd(10)} ${(ms / 1000).toFixed(1)} s, of it ${(own / 1000).toFixed(1)} s of the processor, longest wait ${wait.toFixed(0)} ms`);
}
const errors = (error: unknown): void => { console.error(error); };
const moving = new Moving({ store, files: new FileFolder(join(root, 'files')), snapshots: new SnapshotFolder(join(root, 'snapshots'), Buffer.alloc(32, 1)), use: new StorageUse(), storageBytes: () => 1e11, onError: errors, limitRestored: () => undefined, opened: () => undefined });
// As in the server.
const log = moveLogInThread(db, LOG_THREAD, errors);
/** Both tables are in memory, as while people work with them. */
async function duplicates(): Promise<void> {
  const need = (): void => undefined;
  for (const id of [big, clients]) await store.memory.ready(id);
  await timed('copy of the table', () => moving.duplicateTable({ baseId: base, tableId: big, userId: ada, name: 'Projects copy', withRecords: true, need }).done);
  await timed('   its results once more', () => moving.settled());
  await timed('copy of a text field', () => moving.duplicateField({ baseId: base, tableId: big, fieldId: texts[1]!, name: 'Text copy', need }));
  await timed('copy of a link', () => moving.duplicateField({ baseId: base, tableId: big, fieldId: client, name: 'Client copy', need }));
  await timed('stopped at the links', async () => {
    const { id, done } = moving.duplicateTable({ baseId: base, tableId: big, userId: ada, name: 'Stopped', withRecords: true, need });
    while (moving.read(ada, id).phase !== 'links') await new Promise((resolve) => { setTimeout(resolve, 5); });
    moving.stop(ada, id);
    return done;
  });
}
async function snapshots(): Promise<void> {
  await timed('snapshot', () => moving.snapshot({ baseId: base, name: 'One', reason: 'person', userId: ada }).done);
  const [snapshot] = moving.snapshots(base);
  console.log(`   ${(statSync(join(root, 'snapshots', snapshot!.id)).size / 1e6).toFixed(1)} MB in the file, database ${(statSync(join(root, 'data.db')).size / 1e6).toFixed(0)} MB`);
  let made: Id<'move'> | null = null;
  await timed('restore', async () => { const { id, done } = moving.restore({ baseId: base, snapshotId: snapshot!.id, name: 'Copy', userId: ada, need: () => undefined }); made = id; return done; });
  const report = moving.report(moving.read(ada, made!).baseId!);
  console.log(JSON.stringify(report.counts), JSON.stringify(report.compared.map(({ where, records, different }) => [where, records, different])), report.left.length);
  await timed('stopped at the end', async () => {
    const { id, done } = moving.restore({ baseId: base, snapshotId: snapshot!.id, name: 'Stopped', userId: ada, need: () => undefined });
    while (moving.read(ada, id).phase !== 'comparing') await new Promise((resolve) => { setTimeout(resolve, 5); });
    moving.stop(ada, id);
    const began = performance.now();
    const result = await done;
    console.log(`   taken away in ${((performance.now() - began) / 1000).toFixed(1)} s`);
    return result;
  });
}
await (process.argv[3] === 'duplicate' ? duplicates() : snapshots());
await log.stop();
db.close();
rmSync(root, { recursive: true, force: true });
