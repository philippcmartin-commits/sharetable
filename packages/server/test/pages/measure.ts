/**
 * Not a test. Times the numbers and charts of a dashboard: node packages/server/test/pages/measure.ts
 * 50,000 records with a select, two numbers, a moment, a text and a link to 1,000 clients.
 */
import { newId, pageConfigSchema } from '@sharetable/shared';
import type { FilterGroup, Id, TableAccess } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { readItem } from '../../src/data/pages/item.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const RECORDS = 50_000;
const CLIENTS = 1000;
const [base, workspace, big, clients, portal, pageId] = [newId('base'), newId('workspace'), newId('table'), newId('table'), newId('interface'), newId('page')];
const [name, status, hours, cost, moment, client, clientName] = [newId('field'), newId('field'), newId('field'), newId('field'), newId('field'), newId('field'), newId('field')];
const options = Array.from({ length: 8 }, (_, index) => ({ id: newId('option'), name: `Option ${index}`, color: 'blue' }));
const ada = newId('user');
const db = openDatabase(':memory:');
let state = 7;
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const used = [name, status, hours, cost, moment, client];

const filter: FilterGroup = { match: 'all', items: [{ fieldId: cost, operator: 'lt', value: 90_000 }] };
const source = { tableId: big, filter, sort: [], fields: used.map((fieldId) => ({ fieldId, editable: false })), allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
const place = { title: 'Item', width: 6, height: 'medium', source };
const sum = { how: 'sum', fieldId: hours };
const chart = (groupBy: string, more: object = {}) => ({ ...place, kind: 'chart', measure: sum, shape: 'bar', groupBy, splitBy: null, interval: null, ...more });
const items = {
  'the number of records': { ...place, kind: 'number', measure: { how: 'count', fieldId: null } }, 'a sum': { ...place, kind: 'number', measure: sum },
  'a chart by option': chart(status), 'by month': chart(moment, { interval: 'month' }), 'by day, split by option': chart(moment, { interval: 'day', splitBy: status }),
  'by linked record': chart(client), 'by a text with 50,000 values': chart(name, { order: 'largest' }),
};
const config = pageConfigSchema.parse({ type: 'dashboard', items: Object.values(items) });

inTransaction(db, () => {
  const at = '2026-12-01T00:00:00.000Z';
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'Europe/Berlin', 1, ?)").run(base, workspace, at);
  for (const [id, primary] of [[big, name], [clients, clientName]] as const) db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(id, base, id, primary, at);
  db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, 'I', 1, ?)").run(portal, base, at);
  db.prepare("INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?1, ?2, 'P', 1, ?3, ?3, ?4)").run(pageId, portal, JSON.stringify(config), at);
  const field = (id: string, table: string, type: string, more: unknown = {}) => db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, table, id, type, JSON.stringify(more), at);
  for (const [id, table] of [[name, big], [clientName, clients]] as const) field(id, table, 'text');
  for (const id of [hours, cost]) field(id, big, 'number', { precision: 0, allowNegative: true });
  field(status, big, 'singleSelect', { options });
  field(moment, big, 'dateTime', { format: 'iso', hour12: false, timeZone: 'Europe/Berlin' });
  field(client, big, 'link', { tableId: clients, reverseFieldId: null, side: 'from', single: true });
  const record = db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, '{}', ?, ?)");
  const link = db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  const people = Array.from({ length: CLIENTS }, () => newId('record'));
  people.forEach((id, index) => record.run(id, clients, index, JSON.stringify({ [clientName]: `Client ${index}` }), at, at));
  for (let index = 1; index <= RECORDS; index += 1) {
    const id = newId('record');
    const when = new Date(Date.parse('2025-01-01T00:00:00Z') + random(700 * 24 * 60) * 60_000).toISOString();
    record.run(id, big, index, JSON.stringify({ [name]: `Task ${index}`, [status]: options[random(8)]?.id, [hours]: random(100), [cost]: random(100_000), [moment]: when }), at, at);
    link.run(client, id, people[random(CLIENTS)] ?? '', index);
  }
});

const access = (tableId: Id<'table'>): TableAccess => ({
  tableId, permissions: new Set(tableId === big ? ['record.read' as const] : []), fields: new Map(tableId === big ? used.map((id) => [id, 'readOnly' as const]) : []), recordFilters: null, doorFilter: tableId === big ? filter : null,
});
const gate: Gate = {
  actor: { kind: 'user', userId: ada, sessionId: newId('session') }, door: { via: 'page', pageId, draft: false }, userId: ada, usersInMyGroups: new Set([ada]), readOnly: false, cause: { userId: ada, via: 'app' },
  table: access, mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: null, nameReadable: true }),
};
const store = new RecordStore({ db, clock: Date.now, recalculate: () => {}, maxRecordsInMemory: 1_000_000, onListenerError: console.error });
await store.memory.ready(big);
const request = { store, baseId: base, gate, gateAt: () => gate, may: () => true };

for (const [item, what] of Object.keys(items).entries()) {
  const times: number[] = [];
  let [blocked, last, isOver] = [0, performance.now(), false];
  const watch = (): void => { const now = performance.now(); blocked = Math.max(blocked, now - last); last = now; if (!isOver) setImmediate(watch); };
  setImmediate(watch);
  for (let run = 0; run < 5; run += 1) {
    const start = performance.now();
    await readItem(request, { interfaceId: portal, pageId, item, draft: false, filter: null });
    times.push(performance.now() - start);
  }
  isOver = true;
  console.log(`${what}: ${(times.toSorted((a, b) => a - b)[2] ?? 0).toFixed(0)} ms, others wait at most ${blocked.toFixed(0)} ms`);
}
