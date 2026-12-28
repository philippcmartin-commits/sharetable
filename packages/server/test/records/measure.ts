/**
 * Not a test. Times writes in a large table: node packages/server/test/records/measure.ts
 * 50,000 records with 30 fields, one of them a link and one a formula; the database is a real file.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Cause, Id, TableAccess } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import type { Recalculate } from '../../src/data/memory/stage.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const RECORDS = 50_000;
const LINKED = 10_000;
const ada = newId('user');
const [base, workspace, big, clients] = [newId('base'), newId('workspace'), newId('table'), newId('table')];
const [title, client, label, clientName, items] = Array.from({ length: 5 }, () => newId('field')) as [Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>];
const texts = Array.from({ length: 14 }, () => newId('field'));
const numbers = Array.from({ length: 13 }, () => newId('field'));

const folder = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const db = openDatabase(join(folder, 'measure.db'));
const row = (index: number) => ({ [title]: `Item ${index}`, ...Object.fromEntries(texts.map((id) => [id, `Some text ${index}`])), ...Object.fromEntries(numbers.map((id, i) => [id, index * (i + 1)])) });
const crowded = newId('record');

inTransaction(db, () => {
  const at = '2026-12-01T00:00:00.000Z';
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  for (const [id, primary] of [[big, title], [clients, clientName]] as const) db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, next_number, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, base, id, primary, RECORDS + 1, at);
  const field = (id: string, table: string, type: string, options: unknown = {}) => db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, table, id, type, JSON.stringify(options), at);
  for (const id of [title, ...texts]) field(id, big, 'text');
  for (const id of numbers) field(id, big, 'number', { precision: 0, allowNegative: true });
  field(client, big, 'link', { tableId: clients, reverseFieldId: items, side: 'from', single: true });
  field(label, big, 'formula', { formula: 'title', result: 'text', timeZone: 'UTC' });
  field(clientName, clients, 'text');
  field(items, clients, 'link', { tableId: big, reverseFieldId: client, side: 'to', single: false });
  const record = db.prepare('INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?)');
  const link = db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  record.run(crowded, clients, 1, JSON.stringify({ [clientName]: 'Crowded' }), at, at);
  for (let index = 1; index <= RECORDS; index += 1) {
    const id = newId('record');
    record.run(id, big, index, JSON.stringify(row(index)), at, at);
    if (index <= LINKED) link.run(client, id, crowded, index);
  }
});

const recalculate: Recalculate = (stage) => {
  for (const { tableId, id, after, kind, fieldIds } of stage.changes()) if (tableId === big && (kind === 'created' || fieldIds.has(title))) stage.setComputed(big, id, label, `= ${String(after.cells[title])}`);
};
const cause: Cause = { userId: ada, via: 'app' };
const access = (tableId: Id<'table'>, fieldIds: Id<'field'>[]): TableAccess =>
  ({ tableId, permissions: new Set(['record.read', 'record.create', 'record.update'] as const), fields: new Map(fieldIds.map((id) => [id, 'editable'])), recordFilters: null, doorFilter: null });
const gate: Gate = {
  actor: { kind: 'user', userId: ada, sessionId: newId('session') }, door: { via: 'base' }, userId: ada, usersInMyGroups: new Set([ada]), readOnly: false, cause,
  table: (id) => (id === big ? access(big, [title, client, ...texts, ...numbers]) : access(clients, [clientName, items])), mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: null, nameReadable: true }),
};
const store = new RecordStore({ db, clock: Date.now, recalculate, maxRecordsInMemory: 1_000_000, onListenerError: console.error });

const time = (what: string, times: number, work: (round: number) => unknown): void => {
  const taken = Array.from({ length: times }, (_, round) => { const start = performance.now(); work(round); return performance.now() - start; }).sort((a, b) => a - b);
  console.log(`${what}: ${(taken[Math.floor(times / 2)] ?? 0).toFixed(1)} ms${times > 1 ? ` (median of ${times}, slowest ${(taken.at(-1) ?? 0).toFixed(1)})` : ''}`);
};
let first: Id<'record'> = crowded;
time('first read of the table into memory', 1, () => {
  const hold = store.memory.hold(base);
  first = [...hold?.table(big)?.keys() ?? []][RECORDS - 1] ?? crowded;
  hold?.release();
});
time('edit one cell', 200, (round) => updateRecords(store, gate, { tableId: big, records: [{ id: first, fields: { [texts[0] ?? title]: `new ${round}` } }] }));
time('create 50 records with 28 filled fields', 20, (round) => createRecords(store, gate, { tableId: big, records: Array.from({ length: 50 }, (_, i) => ({ fields: row(round * 50 + i) })) }));
time(`create 50 records linked to one that has ${LINKED} links`, 20, () => createRecords(store, gate, { tableId: big, records: Array.from({ length: 50 }, (_, i) => ({ fields: { [title]: `L ${i}`, [client]: [crowded] } })) }));
time(`rename the record that has ${LINKED} links`, 5, (round) => updateRecords(store, gate, { tableId: clients, records: [{ id: crowded, fields: { [clientName]: `Name ${round}` } }] }));
db.close();
rmSync(folder, { recursive: true, force: true });
