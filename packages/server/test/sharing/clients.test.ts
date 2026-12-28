import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, SharingAnswer } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import type { ContentSite } from '../handlers/contentSite.ts';
import { Screen } from '../live/screen.ts';
import { dashboard, source } from '../pages/studio.ts';
import { agency, is } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
/** Everything of Bolt says BOLT somewhere, also the names of files. */
const BOLT = /BOLT/i;
beforeEach(async () => { a = await agency(); });
const client = (group: string, email: string, more: object = {}) => ({ to: { email }, role: 'commenter', client: a.asClient(group), open: [], ...more });
const file = (name: string): FormData => { const form = new FormData(); form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), name); return form; };

describe('two clients on the same page', () => {
  let page: Id<'page'>;
  let numbers: Id<'page'>;
  const records: Record<string, Id<'record'>> = {};
  const attached: Record<string, string> = {};
  const inProjects = () => `${a.inBase}/tables/${a.projects}`;
  beforeEach(async () => {
    for (const name of ['Acme', 'Bolt']) {
      const bill = await a.add(a.invoices, { [a.number]: `Bill ${name}`, [a.owner]: name, [a.sum]: 10 });
      records[name] = await a.add(a.projects, { [a.title]: `Roof ${name}`, [a.client]: name, [a.bills]: [bill] });
      records[`${name} bill`] = bill;
      attached[name] = (await a.must('ada', 'POST', `${inProjects()}/records/${records[name]}/fields/${a.files}/attachments`, file(`plan-${name}.pdf`))).id;
    }
    // Shares a record of the other table, so that a link leads across.
    await a.change(records['Acme']!, { [a.bills]: [records['Acme bill'], records['Bolt bill']] }, 'ada', a.projects);
    await a.change(records['Bolt']!, { [a.notes]: 'BOLT note' }, 'ada', a.projects);
    page = await a.projectPage();
    numbers = await a.page(dashboard(
      { kind: 'number', source: source(a.projects, []), measure: { how: 'count', fieldId: null } },
      { kind: 'chart', source: source(a.projects, [a.client]), measure: { how: 'count', fieldId: null }, shape: 'bar', groupBy: a.client, splitBy: null, interval: null },
      { kind: 'number', source: source(a.invoices, [{ fieldId: a.sum, shown: false }]), measure: { how: 'sum', fieldId: a.sum } },
    ), 'Numbers');
    for (const name of ['Acme', 'Bolt']) expect((await a.accept(name, await a.invite(client(name, `${name}@example.com`)))).status).toBe(200);
  });
  const ask = (method: string, path: string, body?: unknown, who = 'Acme') => a.as(who).send(method, path, body);
  const through = (path: string) => `${inProjects()}${path}?page=${page}`;

  it('the list, the search, the count and the groups have only their own', async () => {
    for (const body of [{}, { search: 'Roof' }, { search: 'Bolt' }, { filter: { match: 'all', items: [{ field: a.client, operator: 'is', value: 'Bolt' }] } }, { group: [{ field: a.client, direction: 'asc' }] }, { sort: [{ field: a.client, direction: 'desc' }] }]) {
      const { status, body: got } = await ask('POST', through('/records/list'), body);
      expect(status, JSON.stringify(got)).toBe(200);
      const own = JSON.stringify(body).includes('Bolt') ? [] : [records['Acme']];
      expect([got.records.map((one: { id: string }) => one.id), got.head.count, (got.head.groups ?? []).length]).toEqual([own, own.length, 'group' in body ? 1 : 0]);
      // The search itself says it, and nothing else may.
      expect(JSON.stringify(got)).not.toMatch(BOLT);
    }
    const query = await ask('POST', through('/records/query'), {});
    expect([query.body.records.length, JSON.stringify(query.body)]).toEqual([1, expect.not.stringMatching(BOLT)]);
  });
  it('the numbers and the charts count only their own', async () => {
    const item = async (index: number, who: string) => (await ask('POST', `${a.at(numbers)}/items/${index}`, {}, who)).body;
    for (const who of ['Acme', 'Bolt']) {
      expect(await item(0, who)).toMatchObject({ value: 1 });
      expect(await item(1, who)).toMatchObject({ count: 1, groups: [{ name: who }] });
      expect(await item(2, who)).toMatchObject({ value: 10, count: 1 });
    }
  });
  it('a link shows no name of a record of the other', async () => {
    const { body } = await ask('GET', through(`/records/${records['Acme']}`));
    expect(body.fields[a.bills]).toEqual([expect.objectContaining({ id: records['Acme bill'], name: 'Bill Acme' })]);
    expect(JSON.stringify(body)).not.toMatch(BOLT);
  });
  it('the record, its history, comments and files of the other are not there', async () => {
    const other = `/records/${records['Bolt']}`;
    for (const path of [other, `${other}/history`, `${other}/comments`, `${other}/fields/${a.files}/attachments/${attached['Bolt']}`, `/records/${records['Acme']}/fields/${a.files}/attachments/${attached['Bolt']}`]) {
      const reply = await ask('GET', through(path));
      expect([reply.status, JSON.stringify(reply.body)], path).toEqual([404, expect.not.stringMatching(BOLT)]);
    }
    expect((await ask('POST', through(`${other}/comments`), { text: 'Hello' })).status).toBe(404);
    expect((await ask('PATCH', through('/records'), { records: [{ id: records['Bolt'], fields: { [a.title]: 'Mine' } }] })).status).toBeGreaterThanOrEqual(400);
    // Their own history says nothing about the link that leads to the other one.
    const history = await ask('GET', through(`/records/${records['Acme']}/history`));
    expect([history.status, JSON.stringify(history.body)]).toEqual([200, expect.not.stringMatching(BOLT)]);
  });
  it('an export is not theirs to make, and without the page nothing is open', async () => {
    expect((await ask('POST', `${inProjects()}/exports?page=${page}`, { viewId: null })).status).toBe(403);
    for (const path of ['/records/query', '/records/list']) expect((await ask('POST', `${inProjects()}${path}`, {})).status).toBe(404);
    // With the right to export, the file has only what is theirs.
    const groupId = a.rows("SELECT id FROM groups WHERE name = 'Acme'")[0]?.['id'];
    await a.must('ada', 'PUT', `${a.inBase}/permissions`, { principal: { type: 'group', id: groupId }, scope: { level: 'interface', id: a.portal }, permission: 'export' });
    const { body: { id } } = await ask('POST', `${inProjects()}/exports?page=${page}`, { viewId: null });
    let state = 'running';
    while (state === 'running') state = (await ask('GET', `${inProjects()}/exports/${id}/state?page=${page}`)).body.status;
    const text = await fetch(`${a.running.url}/api/v1${inProjects()}/exports/${id}?page=${page}`, { headers: { cookie: a.as('Acme').cookie() } }).then((reply) => reply.text());
    expect([text.includes('Roof Acme'), BOLT.test(text)]).toEqual([true, false]);
  });
  it('an open screen hears nothing of the other, not even that there is something', async () => {
    const port = Number(new URL(a.running.url).port);
    const site = { live: a.running.parts.live, port } as ContentSite;
    const screen = await Screen.open(site, { headers: { cookie: a.as('Acme').cookie(), origin: `http://127.0.0.1:${port}` } });
    await screen.watchAll([{ tableId: a.projects, records: [records['Acme']!, records['Bolt']!], door: { page } }], a.base as Id<'base'>);
    await screen.news();
    const before = screen.texts.length;
    await a.change(records['Bolt']!, { [a.title]: 'BOLT changed' }, 'ada', a.projects);
    await a.add(a.projects, { [a.title]: 'BOLT new', [a.client]: 'Bolt' });
    expect(await screen.news()).toEqual([]);
    expect(screen.texts.slice(before).join()).not.toMatch(BOLT);
    await a.change(records['Acme']!, { [a.title]: 'Roof Acme 2' }, 'ada', a.projects);
    expect(await screen.news()).toMatchObject([{ type: 'records', changed: [{ id: records['Acme'] }] }]);
  });
  it('neither knows that the other one is there', async () => {
    for (const path of ['/workspaces', a.all, a.at(page), `${a.inBase}/people`, a.sharing, '/users', '/groups', '/me/notifications']) {
      expect(JSON.stringify((await ask('GET', path)).body ?? ''), path).not.toMatch(BOLT);
    }
  });
  it('whoever leaves the group has nothing left, instead of everything', async () => {
    const [group] = a.rows("SELECT id FROM groups WHERE name = 'Acme'");
    const [person] = a.rows("SELECT id FROM users WHERE name = 'Acme'");
    await a.must('ada', 'PATCH', `/groups/${group?.['id']}`, { remove: [person?.['id']] });
    await ask('POST', '/session', { email: 'acme@example.com', password: 'violet-Gravel-tuba-31' });
    expect((await ask('POST', through('/records/list'), {})).status).toBe(404);
    expect((await ask('GET', '/workspaces')).body.workspaces).toEqual([]);
  });
});

describe('sharing with a client', () => {
  const tables = async (name: string) => ((await a.must('ada', 'GET', a.sharing)) as SharingAnswer).groups.find((one) => one.name === name)?.tables;
  beforeEach(async () => { await a.projectPage(); });
  const counts = () => a.rows('SELECT (SELECT count(*) FROM groups) AS groups, (SELECT count(*) FROM record_rules) AS rules, (SELECT count(*) FROM role_grants) AS grants, (SELECT count(*) FROM account_links) AS links')[0];

  it('says for each table what they see, also where only its names appear', async () => {
    const plan = (limits?: object[]) => a.must('ada', 'POST', `${a.sharing}/plan`, { role: 'viewer', ...(limits ? { client: { group: { name: 'Acme' }, limits } } : {}) });
    const [projects, invoices] = [{ tableId: a.projects, name: 'Projects', as: 'records', totals: [], fixed: false }, { tableId: a.invoices, name: 'Invoices', as: 'names', totals: [], fixed: false }];
    expect(await plan()).toEqual({ tables: [{ ...projects, sees: 'all' }, { ...invoices, sees: 'all' }], members: 0, limited: 0 });
    expect((await plan([{ tableId: a.projects, records: is(a.client, 'Acme') }])).tables).toEqual([{ ...projects, sees: 'some' }, { ...invoices, sees: 'all' }]);
    expect((await plan([{ tableId: a.projects, records: is(a.client, 'Acme') }, { tableId: a.invoices, records: 'none' }])).tables.map((one: { sees: string }) => one.sees)).toEqual(['some', 'none']);
    expect(counts()).toMatchObject({ rules: 0, groups: 0 });
  });
  it('names fields that are worked out from records the client does not see', async () => {
    const all = await a.field(a.projects, 'Billed', 'rollup', { linkFieldId: a.bills, targetFieldId: a.sum, formula: 'SUM(values)', filter: null, format: null });
    const seen = await a.field(a.projects, 'Numbers', 'lookup', { linkFieldId: a.bills, targetFieldId: a.number, filter: null });
    const twice = await a.field(a.projects, 'Twice', 'formula', { formula: '{Billed} * 2', format: null });
    await a.page({ type: 'list', source: source(a.projects, [a.title, all, seen, twice]), layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [] }, 'Totals');
    const plan = async (limits: object[]) => (await a.must('ada', 'POST', `${a.sharing}/plan`, { role: 'viewer', client: { group: { name: 'Acme' }, limits } })).tables[0].totals;
    expect(await plan([{ tableId: a.invoices, records: is(a.owner, 'Acme') }])).toEqual(['Billed', 'Twice']);
    // Whoever sees all invoices learns nothing from their sum.
    expect(await plan([{ tableId: a.projects, records: is(a.client, 'Acme') }])).toEqual([]);
  });
  it('refuses a table that would be open without anybody having said so, and changes nothing', async () => {
    const before = counts();
    const half = { group: { name: 'Acme' }, limits: [{ tableId: a.projects, records: is(a.client, 'Acme') }] };
    await refused(a.share('ada', client('Acme', 'acme@example.com', { client: half })), 'conflict', /open without any limit/);
    expect(counts()).toEqual(before);
    expect((await a.share('ada', client('Acme', 'acme@example.com', { client: half, open: [a.invoices] }))).status).toBe(200);
    expect((await tables('Acme'))?.map(({ sees, fixed }) => [sees, fixed])).toEqual([['some', true], ['all', false]]);
  });
  it('notices that a rule for everyone opens more than the new one closes', async () => {
    await a.must('ada', 'PUT', `${a.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: a.projects, records: 'all' });
    await refused(a.share('ada', client('Acme', 'acme@example.com')), 'conflict', /open without any limit/);
    expect((await a.must('ada', 'POST', `${a.sharing}/plan`, { role: 'viewer', client: a.asClient('Acme') })).tables[0].sees).toBe('all');
  });
  it('makes no limit wider for people who are in the group, and says how many get one', async () => {
    await a.person('ben', 'editor');
    await a.person('carl', 'editor');
    const { id } = await a.must('ada', 'POST', '/groups', { name: 'Old' });
    await a.must('ada', 'PATCH', `/groups/${id}`, { add: [a.people.get('ben'), a.people.get('carl')] });
    const { limits } = a.asClient('Acme');
    const plan = { role: 'viewer', client: { group: { id }, limits } };
    expect(await a.must('ada', 'POST', `${a.sharing}/plan`, plan)).toMatchObject({ members: 2, limited: 2 });
    await a.recordRule('ben', a.projects, is(a.client, 'Bolt'));
    const before = counts();
    await refused(a.send('ada', 'POST', `${a.sharing}/plan`, plan), 'conflict', /would see more/);
    await refused(a.share('ada', { ...plan, to: { email: 'acme@example.com' }, open: [] }), 'conflict', /would see more/);
    expect(counts()).toEqual(before);
  });
  it('changes nothing for anybody outside the group', async () => {
    await a.add(a.projects, { [a.title]: 'One', [a.client]: 'Acme' });
    await a.add(a.projects, { [a.title]: 'Two', [a.client]: 'Bolt' });
    await a.person('ben', 'editor');
    await a.person('carl', 'editor');
    await a.recordRule('carl', a.projects, is(a.client, 'Bolt'));
    const seen = async (who: string) => (await a.must(who, 'POST', `${a.records(a.projects)}/query`, {})).records.map((one: { fields: Record<string, unknown> }) => one.fields[a.title]).sort();
    const all = async () => Promise.all(['ada', 'olga', 'ben', 'carl'].map(seen));
    const before = await all();
    expect(before).toEqual([['One', 'Two'], ['One', 'Two'], ['One', 'Two'], ['Two']]);
    await a.invite(client('Acme', 'acme@example.com'));
    expect(await all()).toEqual(before);
  });
  it('a second person joins the group, with the limits it has', async () => {
    await a.accept('Acme', await a.invite(client('Acme', 'acme@example.com')));
    const [group] = a.rows('SELECT id FROM groups');
    const again = { group: { id: group?.['id'] }, limits: [] };
    await refused(a.share('ada', client('', 'anna@example.com', { client: again, role: 'editor' })), 'conflict', /another role/);
    await refused(a.share('ada', client('', 'anna@example.com', { client: { ...again, limits: a.asClient('Acme').limits } })), 'conflict', /limit of its own/);
    await a.accept('Anna', await a.invite(client('', 'anna@example.com', { client: again })));
    expect((await a.must('ada', 'GET', '/groups')).groups[0].userIds).toHaveLength(2);
    expect((await a.as('Anna').send('GET', a.all)).body.interfaces).toHaveLength(1);
  });
  it('an invite of a client is dead once the group has lost the interface', async () => {
    const secret = await a.invite(client('Acme', 'acme@example.com'));
    const { grants } = await a.must('ada', 'GET', a.sharing) as SharingAnswer;
    await a.must('ada', 'DELETE', `${a.inBase}/access/${grants.find(({ principal }) => principal.type === 'group')?.id}`);
    expect([(await a.look(secret)).status, (await a.accept('Acme', secret)).status]).toEqual([404, 404]);
  });
  it('takes nobody who has more in this base, and no group that opens the base itself', async () => {
    await refused(a.share('ada', { ...client('Acme', ''), to: { userId: a.people.get('guest') } }), 'conflict', /something else in this base/);
    await a.person('ben', null);
    expect((await a.share('ada', { ...client('Acme', ''), to: { userId: a.people.get('ben') } })).body).toEqual({ invite: null });
    const { id } = await a.must('ada', 'POST', '/groups', { name: 'Team' });
    await a.must('ada', 'PUT', `${a.inBase}/access`, { principal: { type: 'group', id }, scope: { level: 'base', id: a.base }, role: 'viewer' });
    await refused(a.share('ada', client('', 'cleo@example.com', { client: { ...a.asClient('x'), group: { id } } })), 'conflict', /open the base itself/);
  });
  it('takes no condition that would mean everything, and no field of another table', async () => {
    const limit = (records: unknown) => a.send('ada', 'POST', `${a.sharing}/plan`, { role: 'viewer', client: { group: { name: 'Acme' }, limits: [{ tableId: a.projects, records }] } });
    await refused(limit({ match: 'all', items: [] }), 'invalidRequest');
    await refused(limit(is(a.owner, 'Acme')), 'invalidValue', /not in this table/);
    await refused(limit('all'), 'invalidRequest');
    await refused(a.send('ada', 'POST', `${a.sharing}/plan`, { role: 'none' }), 'invalidRequest');
  });
});
