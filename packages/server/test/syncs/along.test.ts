import type { CreatedSync, Id, SyncOffer, TableDescription } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { House } from './house.ts';

/** "Work" has tasks for firms, and firms have people. A sync of the tasks can take the firms along. */
let h: House;
let firms: Id<'table'>;
let people: Id<'table'>;
let of: Record<'firm' | 'city' | 'tasks' | 'people' | 'person' | 'link', Id<'field'>>;
let birch: Id<'record'>;
const text = (name: string) => ({ name, type: 'text', options: {} });
const reverseIn = (table: string, from: string) => String(h.work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link' AND json_extract(options, '$.tableId') = ?").get(table, from)?.['id']) as Id<'field'>;
const tables = async (base: string): Promise<TableDescription[]> => (await h.work.must('ada', 'GET', `/bases/${base}`)).tables;
const count = () => ['syncs', 'tables', 'fields', 'sync_fields'].map((name) => Number(h.work.db.prepare(`SELECT count(*) AS n FROM ${name}`).get()?.['n']));
const plain = (...ids: string[]) => ids.map((fieldId) => ({ fieldId }));
const back = (...ids: string[]) => ids.map((fieldId) => ({ fieldId, goesBack: true }));
const along = (more: object = {}) => ({ sourceTableId: firms, fields: plain(of.firm), ...more });
const body = (list: object[], more: object = {}) => ({ sourceTableId: h.work.tasks, fields: plain(h.work.name, of.link), along: list, ...more });
const make = (input: object, who = 'ada') => h.work.send(who, 'POST', h.syncsOf(h.clients), input);
const made = async (input: object, who = 'ada') => {
  const created: CreatedSync = await h.work.must(who, 'POST', h.syncsOf(h.clients), input);
  await h.settled();
  return { tasks: h.copyOf(created), others: created.along.map(h.copyOf), warnings: created.warnings };
};
const names = (cells: unknown[]) => cells.map((cell) => (Array.isArray(cell) ? cell.map((one: { name: string }) => one.name) : cell));

beforeEach(async () => {
  h = await house();
  const { work } = h;
  const [firmTable, personTable] = [await h.table(work.base, 'Firms', [text('Firm'), text('City')]), await h.table(work.base, 'People', [text('Person')])];
  [firms, people] = [firmTable.id, personTable.id];
  const link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: true } });
  const toPeople = await h.field(work.base, firms, { name: 'Contacts', type: 'link', options: { tableId: people, withReverse: true } });
  of = { firm: firmTable.fields[0]!, city: firmTable.fields[1]!, person: personTable.fields[0]!, link, people: toPeople, tasks: reverseIn(firms, work.tasks) };
  const ann = await work.add(people, { [of.person]: 'Ann' });
  birch = await work.add(firms, { [of.firm]: 'Birch', [of.city]: 'Bonn', [of.people]: [ann] });
  await work.add(firms, { [of.firm]: 'Fir', [of.city]: 'Köln' });
  await work.add(work.tasks, { [work.name]: 'Poster', [link]: [birch] });
});

describe('a linked table that comes along', () => {
  it('makes a real link with one request, and nothing of it that nobody chose', async () => {
    const { tasks, others: [copy] } = await made(body([along()]));
    const there = await tables(h.clients);
    expect(there.map(({ name }) => name)).toEqual(['Tasks', 'Firms']);
    expect(there[0]!.fields.find(({ id }) => id === tasks.of(of.link))).toMatchObject({ type: 'link', access: 'readOnly', options: { tableId: copy!.tableId } });
    expect(names(await h.column(h.clients, tasks.tableId, tasks.of(of.link)))).toEqual([['Birch']]);
    // The far end of the link was not chosen, so it is an ordinary field that people add themselves, or none.
    expect((await h.view(copy!.id)).fields.map(({ sourceFieldId }) => sourceFieldId)).toEqual([of.firm]);
    expect(JSON.stringify(h.work.db.prepare('SELECT r.cells FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ?').all(h.clients))).not.toMatch(/Bonn|Köln/);
    expect(await h.column(h.clients, copy!.tableId, copy!.of(of.firm))).toEqual(['Birch', 'Fir']);
  });
  it('goes both ways from the first moment, on both ends', async () => {
    const { tasks, others: [copy] } = await made(body([along({ fields: back(of.firm, of.tasks), mayCreate: true })], { fields: back(h.work.name, of.link) }));
    const link = async () => names(await h.column(h.work.base, h.work.tasks, of.link));
    const [task] = await h.rows(h.clients, tasks.tableId);
    const fir = (await h.rows(h.clients, copy!.tableId)).find((row) => row.fields[copy!.of(of.firm)] === 'Fir')!;
    await h.change(h.clients, tasks.tableId, task!.id, { [tasks.of(of.link)]: [fir.id] });
    await h.settled();
    expect(await link()).toEqual([['Fir']]);
    await h.change(h.clients, copy!.tableId, fir.id, { [copy!.of(of.tasks)]: [] });
    await h.settled();
    expect(await link()).toEqual([null]);
  });
  it('brings only the records of its own conditions', async () => {
    const { tasks, others: [copy] } = await made(body([along({ conditions: { match: 'all', items: [{ fieldId: of.city, operator: 'is', value: 'Köln' }] } })]));
    expect(await h.column(h.clients, copy!.tableId, copy!.of(of.firm))).toEqual(['Fir']);
    expect(await h.column(h.clients, tasks.tableId, tasks.of(of.link))).toEqual([null]);
  });
  it('leaves links that lead further on as names, which can follow later', async () => {
    const { others: [copy] } = await made(body([along({ fields: plain(of.firm, of.people) })]));
    expect(await h.column(h.clients, copy!.tableId, copy!.of(of.people))).toEqual(['Ann', null]);
    expect((await tables(h.clients)).map(({ name }) => name)).toEqual(['Tasks', 'Firms']);
    const at = `${h.syncsOf(h.clients)}/${copy!.id}`;
    await h.work.must('ada', 'PATCH', at, { fields: plain(of.firm, of.people), along: [{ sourceTableId: people, fields: plain(of.person) }] });
    await h.settled();
    expect(names(await h.column(h.clients, copy!.tableId, copy!.of(of.people)))).toEqual([['Ann'], null]);
  });
});

describe('all or nothing', () => {
  it('makes no table if one of them is refused, and says which', async () => {
    const before = count();
    const reply = await make(body([along({ sourceTableId: people, fields: plain(of.person) })]));
    expect(reply.body.error).toMatchObject({ code: 'invalidValue', path: ['along', 0, 'sourceTableId'], message: expect.stringMatching(/None of the chosen fields links/) });
    // A field of another table.
    await refused(make(body([along({ fields: plain(of.firm, h.work.name) })])), 'notAllowed');
    await refused(make(body([along(), along()])), 'invalidRequest', /come along once/);
    expect(count()).toEqual(before);
    // The second table fails after the first has its row.
    const done = await h.field(h.work.base, firms, { name: 'Done', type: 'checkbox', options: {} });
    const [syncs, tableCount] = count();
    await refused(make(body([along({ fields: plain(done) })])), 'invalidValue', /name the records/);
    expect(count().slice(0, 2)).toEqual([syncs, tableCount]);
  });
  it('refuses a table that this person syncs already, also while that sync is paused', async () => {
    const own = await h.sync([of.firm], { from: firms });
    await refused(make(body([along()])), 'conflict', /synced into this base already/);
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${own.id}/pause`);
    await refused(make(body([along()])), 'conflict', /synced into this base already/);
    const { tasks } = await made(body([]));
    expect(await h.column(h.clients, tasks.tableId, tasks.of(of.link))).toEqual(['Birch']);
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${own.id}/resume`);
    await h.settled();
    expect(names(await h.column(h.clients, tasks.tableId, tasks.of(of.link)))).toEqual([['Birch']]);
  });
});

describe('the rights for a table that comes along', () => {
  let max: Id<'user'>;
  const limit = async (role: string) => {
    await h.work.must('ada', 'PUT', `/bases/${h.work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: firms }, role });
    await h.work.signIn('max');
  };
  const offer = (): Promise<SyncOffer> => h.work.must('max', 'GET', `${h.tableOf(h.work.base, h.work.tasks)}/syncOffer?into=${h.clients}`);
  beforeEach(async () => {
    max = await h.work.person('max', null);
    const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
    const { id: role } = await h.work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL });
    for (const base of [h.work.base, h.clients]) await h.grant(max, base, role);
    await h.work.signIn('max');
  });
  it('are asked for that table too', async () => {
    const before = count();
    await limit('editor');
    await refused(make(body([along()]), 'max'), 'notAllowed', /manage access to the source table/);
    await limit('none');
    const [closed, unknown] = [await make(body([along()]), 'max'), await make(body([along({ sourceTableId: people.replace(/.{6}$/, 'zzzzzz') })]), 'max')];
    expect(closed.body).toEqual(unknown.body);
    expect(closed.status).toBe(404);
    expect((await offer()).fields.find(({ fieldId }) => fieldId === of.link)?.link).toMatchObject({ tableId: null, copy: null });
    expect(count()).toEqual(before);
  });
  it('are asked for each field, and for what may go back', async () => {
    // The names of people say something about a table that Max can't open.
    await h.work.must('ada', 'PUT', `/bases/${h.work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: people }, role: 'none' });
    await h.work.signIn('max');
    await refused(make(body([along({ fields: plain(of.firm, of.people) })]), 'max'), 'notAllowed', /to see every chosen field/);
    const { id: reader } = await h.work.must('ada', 'POST', '/roles', { name: 'Reads', rank: 71, permissions: ['record.read', 'schema.manage', 'access.manage', 'export'] });
    await limit(reader);
    await refused(make(body([along({ fields: back(of.firm) })]), 'max'), 'notAllowed', /to edit every field that goes back/);
    await refused(make(body([along({ mayCreate: true })]), 'max'), 'notAllowed', /to create records in the source/);
    await made(body([along({ fields: plain(of.firm, of.city) })]), 'max');
  });
  it('warn for each table of what others will see, before and afterwards', async () => {
    expect((await offer()).fields.some(({ isLimited }) => isLimited)).toBe(false);
    const mia = await h.work.person('mia', 'viewer');
    await h.work.must('ada', 'PUT', `/bases/${h.work.base}/field-rules`, { fieldId: of.city, principal: { type: 'user', id: mia }, access: 'hidden' });
    const ofFirms: SyncOffer = await h.work.must('ada', 'GET', `${h.tableOf(h.work.base, firms)}/syncOffer?into=${h.clients}`);
    expect(ofFirms.fields.filter(({ isLimited }) => isLimited).map(({ fieldId }) => fieldId)).toEqual([of.city]);
    // Whoever does not manage access there does not learn of the rule.
    await h.work.person('noah', 'viewer');
    const asNoah: SyncOffer = await h.work.must('noah', 'GET', `${h.tableOf(h.work.base, firms)}/syncOffer?into=${h.clients}`);
    expect(asNoah.fields.map(({ fieldId }) => fieldId)).toContain(of.city);
    expect(asNoah.fields.some(({ isLimited }) => isLimited) || asNoah.isLimited).toBe(false);
    expect((await made(body([along({ fields: plain(of.firm, of.city) })]))).warnings).toHaveLength(1);
  });
  it('are asked again in every round: one that lost its table rests, and the link stays as it is', async () => {
    const { tasks, others: [copy] } = await made(body([along()]), 'max');
    await limit('viewer');
    await h.work.change(birch, { [of.firm]: 'Birch & Co' }, 'ada', firms);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(await h.view(copy!.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(await h.column(h.clients, copy!.tableId, copy!.of(of.firm))).toEqual(['Birch', 'Fir']);
    expect(names(await h.column(h.clients, tasks.tableId, tasks.of(of.link)))).toEqual([['Birch']]);
  });
});

describe('a table that follows later', () => {
  it('turns the names into links and keeps the field', async () => {
    const { tasks } = await made(body([]));
    const before = tasks.of(of.link);
    expect(await h.column(h.clients, tasks.tableId, before)).toEqual(['Birch']);
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${tasks.id}`, { fields: back(h.work.name, of.link), along: [along({ fields: back(of.firm) })] });
    await h.settled();
    expect(tasks.of(of.link)).toBe(before);
    expect(names(await h.column(h.clients, tasks.tableId, before))).toEqual([['Birch']]);
    expect((await tables(h.clients))[0]!.fields.find(({ id }) => id === before)).toMatchObject({ type: 'link', access: 'editable' });
  });
  it('can only be added by whoever keeps the sync', async () => {
    const { tasks } = await made(body([]));
    await h.work.person('max', 'owner');
    await h.grant(String(h.work.db.prepare("SELECT id FROM users WHERE name = 'max'").get()?.['id']), h.clients, 'owner');
    await h.work.signIn('max');
    const before = count();
    await refused(h.work.send('max', 'PATCH', `${h.syncsOf(h.clients)}/${tasks.id}`, { along: [along()] }), 'conflict', /Take it over first/);
    expect(count()).toEqual(before);
  });
});
