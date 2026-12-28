/**
 * Not a test. Times reading in a large table: node packages/server/test/query/measure.ts
 * 50,000 records with 30 fields: 14 texts, 12 numbers, 2 selects, a link to 1,000 clients and a lookup of their name.
 */
import { listRecordsSchema, newId } from '@sharetable/shared';
import type { FilterGroup, Id, TableAccess } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { ReadBudget } from '../../src/data/query/budget.ts';
import { Cursors } from '../../src/data/query/cursors.ts';
import { listRecords } from '../../src/data/query/list.ts';
import { queryRecords, readRecord } from '../../src/data/query/read.ts';
import type { QueryInput } from '../../src/data/query/plan.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const RECORDS = 50_000;
const CLIENTS = 1000;
const ada = newId('user');
const [base, workspace, big, clients] = [newId('base'), newId('workspace'), newId('table'), newId('table')];
const many = (length: number): Id<'field'>[] => Array.from({ length }, () => newId('field'));
const [texts, numbers, selects] = [many(14), many(12), many(2)];
const [client, clientName, clientCity, city] = [newId('field'), newId('field'), newId('field'), newId('field')];
const choices = Array.from({ length: 8 }, (_, index) => ({ id: newId('option'), name: `Option ${index}`, color: 'blue' }));
const [text = 'fldX', other = 'fldX'] = texts;
const [number = 'fldX'] = numbers;
const [select = 'fldX'] = selects;
const db = openDatabase(':memory:');
let state = 7;
const random = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
const words = ['paint', 'House', 'garden', 'Über', 'roof 12', 'Invoice', 'summer', 'north'];
const some = (): string => `${words[random(8)]} ${words[random(8)]} ${random(10_000)}`;

inTransaction(db, () => {
  const at = '2026-12-01T00:00:00.000Z';
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  for (const [id, primary] of [[big, text], [clients, clientName]] as const) db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(id, base, id, primary, at);
  const field = (id: string, table: string, type: string, options: unknown = {}) => db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, table, id, type, JSON.stringify(options), at);
  for (const id of texts) field(id, big, 'text');
  for (const id of numbers) field(id, big, 'number', { precision: 0, allowNegative: true });
  for (const id of selects) field(id, big, 'singleSelect', { options: choices });
  field(client, big, 'link', { tableId: clients, reverseFieldId: null, side: 'from', single: true });
  field(city, big, 'lookup', { linkFieldId: client, targetFieldId: clientCity, filter: null });
  field(clientName, clients, 'text');
  field(clientCity, clients, 'text');
  const record = db.prepare('INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const link = db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
  const people = Array.from({ length: CLIENTS }, (_, index) => ({ id: newId('record'), city: some(), name: `Client ${index}` }));
  people.forEach((one, index) => record.run(one.id, clients, index, JSON.stringify({ [clientName]: one.name, [clientCity]: one.city }), '{}', at, at));
  for (let index = 1; index <= RECORDS; index += 1) {
    const id = newId('record');
    const one = people[random(CLIENTS)];
    const cells = { ...Object.fromEntries(texts.map((field) => [field, some()])), ...Object.fromEntries(numbers.map((field) => [field, random(100_000)])), ...Object.fromEntries(selects.map((field) => [field, choices[random(8)]?.id])) };
    record.run(id, big, index, JSON.stringify(cells), JSON.stringify({ [city]: [{ recordId: one?.id, value: one?.city }] }), at, at);
    link.run(client, id, one?.id ?? '', index);
  }
});

const access = (tableId: Id<'table'>, fieldIds: Id<'field'>[], recordFilters: FilterGroup[] | null): TableAccess =>
  ({ tableId, permissions: new Set(['record.read', 'export'] as const), fields: new Map(fieldIds.map((id) => [id, 'editable'])), recordFilters, doorFilter: null });
const gate = (limited: boolean): Gate => ({
  actor: { kind: 'user', userId: ada, sessionId: newId('session') }, door: { via: 'base' }, userId: ada, usersInMyGroups: new Set([ada]), readOnly: false, cause: { userId: ada, via: 'app' },
  table: (id) => (id === big ? access(big, [...texts, ...numbers, ...selects, client, city], limited ? [{ match: 'all', items: [{ fieldId: number, operator: 'lt', value: 90_000 }] }] : null) : access(clients, [clientName, clientCity], null)),
  mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: limited ? [{ match: 'all', items: [{ fieldId: clientName, operator: 'doesNotContain', value: '7' }] }] : null, nameReadable: true }),
});
const store = new RecordStore({ db, clock: Date.now, recalculate: () => {}, maxRecordsInMemory: 1_000_000, onListenerError: console.error });
const reads = { store, cursors: new Cursors(Date.now), budget: new ReadBudget({ limits: () => ({ tokenRecordsPerHour: 0, sessionRecordsPerHour: 0, pageWithoutExport: 100 }), clock: Date.now, onFirstRefusal: () => {} }) };

/** `blocked`: the longest time no other request could have been answered. */
async function time(what: string, times: number, work: () => unknown): Promise<void> {
  const taken: number[] = [];
  let blocked = 0;
  for (let round = 0; round < times; round += 1) {
    let last = performance.now();
    let isOn = true;
    const look = (): void => { const now = performance.now(); blocked = Math.max(blocked, now - last); last = now; if (isOn) setImmediate(look); };
    const start = performance.now();
    setImmediate(look);
    await work();
    taken.push(performance.now() - start);
    look();
    isOn = false;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
  taken.sort((a, b) => a - b);
  console.log(`${what}: ${(taken[Math.floor(times / 2)] ?? 0).toFixed(1)} ms (median of ${times}, fastest ${(taken[0] ?? 0).toFixed(1)}, slowest ${(taken.at(-1) ?? 0).toFixed(1)}, longest without a break ${blocked.toFixed(1)})`);
}
const [ann, ben] = [gate(false), gate(true)];
const query = (who: Gate, input: Partial<QueryInput>) => queryRecords(reads, who, big, { namesInAnswer: false, ...input });
const third: QueryInput['filter'] = { match: 'all', items: [{ field: number, operator: 'lt', value: 60_000 }, { field: select, operator: 'isNot', value: choices[0]?.id ?? '' }, { field: text, operator: 'contains', value: 'a' }] };

await time('first read of the table into memory', 1, () => query(ann, {}));
await time('first page, no filter', 15, () => query(ann, {}));
await time('filter with 3 conditions', 15, () => query(ann, { filter: third }));
await time('sort all by a number', 15, () => query(ann, { sort: [{ field: number, direction: 'desc' }] }));
await time('sort all by a text', 15, () => query(ann, { sort: [{ field: other, direction: 'asc' }] }));
await time('sort all by an option and a text', 15, () => query(ann, { sort: [{ field: select, direction: 'asc' }, { field: other, direction: 'desc' }] }));
await time('filter with 3 conditions and sort by an option and a text', 15, () => query(ann, { filter: third, sort: [{ field: select, direction: 'asc' }, { field: other, direction: 'desc' }] }));
await time('the same for someone with rules on both tables', 15, () => query(ben, { filter: third, sort: [{ field: select, direction: 'asc' }, { field: other, direction: 'desc' }] }));
await time('with rules, sort by link and lookup', 15, () => query(ben, { sort: [{ field: client, direction: 'asc' }, { field: city, direction: 'asc' }] }));
await time('search in all fields, found nowhere', 15, () => query(ann, { search: 'nowhere to be found' }));
const search = (text: string, place?: string) => listRecords(reads, ann, big, listRecordsSchema.parse({ search: text, ...(place ? { place } : {}) }));
await time('open a list with a search for a word', 15, () => search('nowhere to be found', 'de'));
await time('the same for a number as the API writes it', 15, () => search('99999.5'));
await time('for a number as it is shown in German', 15, () => search('99.999,5', 'de'));
await time('for one that is in many records', 15, () => search('99.9', 'de'));
const sorted: Partial<QueryInput> = { filter: third, sort: [{ field: other, direction: 'asc' }] };
const { cursor } = await query(ben, sorted);
const list = cursor?.split('.')[0] ?? '';
await time('a following page of 100', 100, () => query(ben, { ...sorted, cursor: `${list}.${random(9000)}` }));
await time('a following page of 1000', 15, () => query(ben, { ...sorted, pageSize: 1000, cursor: `${list}.${random(9000)}` }));
const windows = (who: Gate, input: object) => listRecords(reads, who, big, listRecordsSchema.parse(input));
const grouped = { group: [{ field: select, direction: 'asc' }], sort: [{ field: other, direction: 'asc' }], summaries: numbers.slice(0, 5).map((field) => ({ field, kind: 'sum' })) };
await time('open a list with groups and 5 sums', 15, () => windows(ann, grouped));
await time('open a list with 2000 groups', 15, () => windows(ann, { ...grouped, group: [{ field: client, direction: 'asc' }] }));
const { head } = await windows(ben, grouped);
await time('a window of 100', 100, () => windows(ben, { ...grouped, list: head?.list, start: random(40_000) }));
await time('a window of 500', 50, () => windows(ben, { ...grouped, list: head?.list, start: random(40_000), size: 500 }));
db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, 'x', 'active', ?)").run(ada, 'ada@example.com', 'Ada', '2026-12-01T00:00:00.000Z');
const remark = db.prepare('INSERT INTO comments (id, record_id, reply_to, author_id, text, created_at, deleted_at) VALUES (?, ?, NULL, ?, ?, ?, NULL)');
inTransaction(db, () => { for (const { id } of db.prepare('SELECT id FROM records WHERE table_id = ?').all(big)) for (let index = 0; index < 3; index += 1) remark.run(newId('comment'), String(id), ada, some().repeat(5), '2026-12-02T00:00:00.000Z'); });
await time('a window of 500 where every record has 3 comments', 50, () => windows(ben, { ...grouped, list: head?.list, start: random(40_000), size: 500 }));
const [first] = (await query(ann, { pageSize: 1 })).records;
await time('one record', 100, () => readRecord(reads, ann, big, first?.id as Id<'record'>));
db.close();
