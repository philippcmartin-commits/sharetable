/**
 * Not a test. Times live updates in a large table: node packages/server/test/live/measure.ts
 * 20 connections of 20 people, half of them with a rule on both tables, each with 100 records on the screen. 50,000 records with 30 fields:
 * 14 texts, 12 numbers, 2 selects, a link to 1,000 clients and a lookup of their name. Real sockets, real access rules, in one process.
 */
import { newId } from '@sharetable/shared';
import type { FilterGroup, Id, Permission } from '@sharetable/shared';
import { createAccessService } from '../../src/access/service.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import type { Gate } from '../../src/data/gate.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { inTransaction } from '../../src/db/open.ts';
import { accountPorts, sessionLook } from '../../src/handlers/accounts.ts';
import { buildServer } from '../../src/http/server.ts';
import type { Handlers } from '../../src/http/server.ts';
import { Live } from '../../src/live/live.ts';
import { add, world } from '../accounts/world.ts';

type RecordId = Id<'record'>;
const [RECORDS, CLIENTS, CONNECTIONS] = [50_000, 1000, 20];
const [base, workspace, big, clients] = [newId('base'), newId('workspace'), newId('table'), newId('table')];
const many = (length: number): Id<'field'>[] => Array.from({ length }, () => newId('field'));
const [texts, numbers, selects] = [many(14), many(12), many(2)];
const [client, clientName, name] = [newId('field'), newId('field'), newId('field')];
const choices = Array.from({ length: 8 }, (_, index) => ({ id: newId('option'), name: `Option ${index}`, color: 'blue' }));
const w = world();
const at = '2026-12-01T00:00:00.000Z';
const ids: RecordId[] = Array.from({ length: RECORDS }, () => newId('record'));
const people: RecordId[] = Array.from({ length: CLIENTS }, () => newId('record'));

inTransaction(w.db, () => {
  w.db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  w.db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  for (const [id, primary] of [[big, texts[0]], [clients, clientName]] as const) w.db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(id, base, id, primary ?? null, at);
  const field = (id: string, table: string, type: string, options: unknown = {}) => w.db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, table, id, type, JSON.stringify(options), at);
  for (const id of texts) field(id, big, 'text');
  for (const id of numbers) field(id, big, 'number', { precision: 0, allowNegative: true });
  for (const id of selects) field(id, big, 'singleSelect', { options: choices });
  field(client, big, 'link', { tableId: clients, reverseFieldId: null, side: 'from', single: true });
  field(name, big, 'lookup', { linkFieldId: client, targetFieldId: clientName, filter: null });
  field(clientName, clients, 'text');
  const record = w.db.prepare('INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  people.forEach((id, index) => record.run(id, clients, index, JSON.stringify({ [clientName]: `Client ${index}` }), '{}', at, at));
  const link = w.db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  ids.forEach((id, index) => {
    const cells = { ...Object.fromEntries(texts.map((one) => [one, `house garden ${index}`])), ...Object.fromEntries(numbers.map((one) => [one, index % 1000])), ...Object.fromEntries(selects.map((one) => [one, choices[index % 8]?.id])) };
    record.run(id, big, index, JSON.stringify(cells), JSON.stringify({ [name]: [{ recordId: people[index % CLIENTS], value: `Client ${index % CLIENTS}` }] }), at, at);
    link.run(client, id, people[index % CLIENTS] ?? '', index);
  });
});

const access = createAccessService({ store: createAccessStore(w.db), recordMatches: () => false });
const store = new RecordStore({ db: w.db, clock: () => w.accounts.clock().getTime(), recalculate, maxRecordsInMemory: 1_000_000, onListenerError: console.error });
const readLimits = () => ({ tokenRecordsPerHour: 0, sessionRecordsPerHour: 10_000_000, pageWithoutExport: 100 });
const live = new Live({ store, readLimits, createGate: access.createGate, access, session: sessionLook(w.accounts), log: console.error });
const hosts: string[] = [];
const app = await buildServer({ ports: { access, ...accountPorts(w.accounts), baseOf: () => null, baseOfInterface: () => null, interfaceOf: () => null, log: () => {}, now: Date.now }, handlers: {} as Handlers, https: false, allowedHosts: hosts, uploadLimit: () => 0, live });
const origin = await app.listen({ port: 0, host: '127.0.0.1' });
hosts.push(new URL(origin).host);

const open = { tableId: big, permissions: new Set(['record.read', 'record.update'] as Permission[]), recordFilters: null, doorFilter: null };
const all: Gate = {
  actor: { kind: 'system', reason: 'import' }, door: { via: 'base' }, userId: null, usersInMyGroups: new Set(), readOnly: false, cause: { userId: null, via: 'system' }, mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: null, nameReadable: true }),
  table: (tableId) => ({ ...open, tableId, fields: new Map([...texts, ...numbers, ...selects, client, name, clientName].map((id) => [id, 'editable'])) }),
};
const save = (tableId: Id<'table'>, records: readonly RecordId[], field: Id<'field'>, value: string | number): void => {
  for (let start = 0; start < records.length; start += 50) updateRecords(store, all, { tableId, records: records.slice(start, start + 50).map((id) => ({ id, fields: { [field]: value } })) });
};
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const arrived: number[] = [];
let bytes = 0;
for (let index = 0; index < CONNECTIONS; index += 1) {
  const person = await add(w, `Person${index}`);
  w.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, 'editor', 't')").run(newId('grant'), person.id, base);
  if (index % 2 === 1) for (const [table, fieldId] of [[big, texts[1]], [clients, clientName]] as const) {
    const rule: FilterGroup = { match: 'all', items: [{ fieldId: fieldId as Id<'field'>, operator: 'doesNotContain', value: 'secret' }] };
    w.db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), person.id, table, JSON.stringify(rule));
  }
  const socket = new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(`${origin.replace('http', 'ws')}/api/v1/live`, { headers: { origin, cookie: `session=${person.session.secret}` } });
  await new Promise((resolve) => { socket.onmessage = resolve; });
  socket.onmessage = ({ data }) => { arrived.push(performance.now()); bytes += String(data).length; };
  socket.send(JSON.stringify({ type: 'watch', baseId: base, tables: [{ tableId: big, records: ids.slice(0, 100) }] }));
}
await pause(1500);

/** `busy`: time this process worked in total after the save, for all connections together. The receiving side is in it too. */
async function time(what: string, rounds: number, work: (round: number) => void): Promise<void> {
  const [delays, busy, saves]: [number[], number[], number[]] = [[], [], []];
  bytes = 0;
  for (let round = 0; round < rounds; round += 1) {
    arrived.length = 0;
    const start = performance.now();
    work(round);
    saves.push(performance.now() - start);
    const before = performance.eventLoopUtilization();
    await pause(400);
    busy.push(performance.eventLoopUtilization(before).active);
    delays.push(...arrived.map((moment) => moment - start));
  }
  const middle = (list: number[]): string => ([...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0).toFixed(1);
  console.log(`${what}: save ${middle(saves)} ms, message after ${middle(delays)} ms (last ${Math.max(...delays).toFixed(1)}), busy ${middle(busy)} ms, ${(bytes / rounds / 1000).toFixed(0)} kB for all`);
}
await time('one edit, first time', 1, () => { save(big, ids.slice(500, 501), texts[2] as Id<'field'>, 'first'); });
await time('one edit', 20, (round) => { save(big, ids.slice(round, round + 1), texts[2] as Id<'field'>, `new ${round}`); });
await time('one edit in the linked table, shown in 50 records', 10, (round) => { save(clients, people.slice(5, 6), clientName as Id<'field'>, `Client new ${round}`); });
await time('the same, going out of sight or coming back for half of the people', 10, (round) => { save(clients, people.slice(7, 8), clientName as Id<'field'>, round % 2 ? 'Client 7' : 'secret'); });
await time('200 records', 10, (round) => { save(big, ids.slice(0, 200), texts[3] as Id<'field'>, `new ${round}`); });
await time('2,000 records', 5, (round) => { save(big, ids.slice(0, 2000), texts[4] as Id<'field'>, `new ${round}`); });
await app.close();
