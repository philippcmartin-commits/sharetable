/**
 * Not a test. Times one export: node packages/server/test/exports/measure.ts
 * 50,000 records with 30 fields: 14 texts, 12 numbers, 2 selects, a link to 1,000 clients and a lookup of their city.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { FilterGroup, Id, TableAccess } from '@sharetable/shared';
import { Exports } from '../../src/data/exports/exports.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import type { Gate } from '../../src/data/gate.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const RECORDS = 50_000, CLIENTS = 1000;
const at = '2026-12-01T00:00:00.000Z';
const [ada, base, workspace, big, clients] = [newId('user'), newId('base'), newId('workspace'), newId('table'), newId('table')];
const many = (length: number): Id<'field'>[] => Array.from({ length }, () => newId('field'));
const [texts, numbers, selects, [client = 'fldX', city = 'fldX', clientName = 'fldX', clientCity = 'fldX']] = [many(14), many(12), many(2), many(4)];
const choices = Array.from({ length: 8 }, (_, index) => ({ id: newId('option'), name: `Option ${index}`, color: 'blue' }));
const root = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const db = openDatabase(join(root, 'data.db'));
let state = 7;
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const words = ['paint', 'House', 'garden, front', 'Über', 'roof 12', '=Invoice', 'summer', 'north'];
const some = (): string => `${words[random(8)]} ${words[random(8)]} ${random(10_000)}`;

inTransaction(db, () => {
  db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, 'a@example.com', 'Ada', 'x', 'active', ?)").run(ada, at);
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  for (const [id, primary] of [[big, texts[0] ?? ''], [clients, clientName]] as const) db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(id, base, id, primary, at);
  const field = (id: string, table: string, type: string, options: unknown = {}) => db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, table, id, type, JSON.stringify(options), at);
  for (const id of texts) field(id, big, 'text');
  for (const id of numbers) field(id, big, 'number', { precision: 0, allowNegative: true });
  for (const id of selects) field(id, big, 'singleSelect', { options: choices });
  field(client, big, 'link', { tableId: clients, reverseFieldId: null, side: 'from', single: true });
  field(city, big, 'lookup', { linkFieldId: client, targetFieldId: clientCity, filter: null });
  for (const id of [clientName, clientCity]) field(id, clients, 'text');
  const record = db.prepare('INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const link = db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  const people = Array.from({ length: CLIENTS }, (_, index) => ({ id: newId('record'), city: some(), name: `Client ${index}` }));
  people.forEach((one, index) => record.run(one.id, clients, index, JSON.stringify({ [clientName]: one.name, [clientCity]: one.city }), '{}', at, at));
  for (let index = 1; index <= RECORDS; index += 1) {
    const [id, one] = [newId('record'), people[random(CLIENTS)]];
    const cells = Object.fromEntries([...texts.map((field) => [field, some()]), ...numbers.map((field) => [field, random(100_000)]), ...selects.map((field) => [field, choices[random(8)]?.id])]);
    record.run(id, big, index, JSON.stringify(cells), JSON.stringify({ [city]: [{ recordId: one?.id, value: one?.city }] }), at, at);
    link.run(client, id, one?.id ?? '', index);
  }
});

const access = (tableId: Id<'table'>, fieldIds: Id<'field'>[], recordFilters: FilterGroup[] | null): TableAccess =>
  ({ tableId, permissions: new Set(['record.read', 'export'] as const), fields: new Map(fieldIds.map((id) => [id, 'readOnly'])), recordFilters, doorFilter: null });
/** `limited`: rules on both tables that hide some of the records. */
const gate = (limited: boolean): Gate => ({
  actor: { kind: 'user', userId: ada, sessionId: newId('session') }, door: { via: 'base' }, userId: ada, usersInMyGroups: new Set([ada]), readOnly: false, cause: { userId: ada, via: 'app' },
  table: (id) => (id === big ? access(big, [...texts, ...numbers, ...selects, client, city], limited ? [{ match: 'all', items: [{ fieldId: numbers[0] ?? 'fldX', operator: 'lt', value: 90_000 }] }] : null) : access(clients, [clientName, clientCity], null)),
  mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: limited ? [{ match: 'all', items: [{ fieldId: clientName, operator: 'doesNotContain', value: '7' }] }] : null, nameReadable: true }),
});
const store = new RecordStore({ db, clock: Date.now, recalculate: () => {}, maxRecordsInMemory: 1_000_000, onListenerError: console.error });
const exports = new Exports({ store, use: new StorageUse(), files: new FileFolder(root), limits: () => ({ storageBytes: 1e9, hours: 1 }), onError: console.error });
const loaded = performance.now();
store.read(big, (stage) => { stage.records(big).next(); stage.records(clients).next(); });
console.log(`reading the tables into memory, once: ${(performance.now() - loaded).toFixed(0)} ms`);

const memory = () => { const { heapUsed, arrayBuffers } = process.memoryUsage(); return (heapUsed + arrayBuffers) / 1e6; };
for (const limited of [false, false, false, true]) {
  globalThis.gc?.();
  const before = memory();
  let [blocked, most, last, isOn] = [0, before, performance.now(), true];
  const look = (): void => { const now = performance.now(); blocked = Math.max(blocked, now - last); last = now; most = Math.max(most, memory()); if (isOn) setImmediate(look); };
  const start = performance.now();
  exports.start(() => gate(limited), { tableId: big, viewId: null, markFormulas: true, separator: ',', asShown: false }, (result) => { console.log(result); });
  look();
  await exports.settled();
  const time = performance.now() - start;
  isOn = false;
  const size = Number(db.prepare('SELECT size FROM exports ORDER BY rowid DESC LIMIT 1').get()?.['size']) / 1e6;
  console.log(`${limited ? 'with rules' : 'without rules'}: ${time.toFixed(0)} ms, file ${size.toFixed(1)} MB, longest without a break ${blocked.toFixed(1)} ms, memory ${before.toFixed(0)} MB before, at most ${most.toFixed(0)} MB`);
}
db.close();
rmSync(root, { recursive: true, force: true });
