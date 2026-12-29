import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { ArrivalReport } from '@toastable/shared';
import { ACCOUNT, TOKEN } from './invented.ts';
import { BY_TOKEN, SIGNED_IN, place } from './moving.ts';
import { studio } from './studio.ts';

const it_ = await place();
const { steps, running } = it_;
const inStudio = (url: string) => studio({ plan: `${url}/media/plan.txt` });
const whyOf = ({ left }: ArrivalReport, where: string): string[] => left.filter((one) => one.where === where).map(({ how, why }) => `${how}: ${why}`);
const everythingIn = (folder: string): string => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => readFileSync(join(one.parentPath, one.name), 'latin1')).join('\n');

it('shows what there is, and what would happen', async () => {
  const { url } = await it_.baserow((at) => studio({ plan: `${at}/media/plan.txt`, elsewhere: 'https://files.example.com/far.txt' }));
  const first = await it_.look({ address: `${url}/database/50/table/101`, login: SIGNED_IN });
  expect(first.body).toEqual({ databases: [{ id: 50, name: 'Projects', workspace: 'Studio', tables: 2 }], database: null });
  const { body: { database } } = await it_.look({ address: url, login: SIGNED_IN, databaseId: 50 });
  expect(database).toMatchObject({ name: 'Projects', tables: [{ name: 'Tasks', fields: 4, records: 2 }, { name: 'Projects', records: 2 }], fileHosts: ['files.example.com'] });
  expect(database!.left).toContainEqual(expect.objectContaining({ where: 'Projects / Secret word', how: 'missing' }));
  expect(JSON.stringify(database)).not.toContain('original');
});

it('brings every type of field, with its values', async () => {
  const server = await it_.baserow(inStudio);
  const state = await it_.start({ address: server.url, login: SIGNED_IN });
  expect(state).toMatchObject({ status: 'ready', name: 'Projects' });
  const content = await steps.content(state.baseId!);
  expect(content['Projects']!.types).toMatchObject({
    Name: 'text', Notes: 'longText', Page: 'url', Mail: 'email', Phone: 'phone', Budget: 'currency', Share: 'number', Stars: 'rating', Active: 'checkbox', Start: 'date', Meeting: 'dateTime', Effort: 'duration',
    State: 'singleSelect', Tags: 'multiSelect', Team: 'multiUser', Papers: 'attachment', Key: 'text', No: 'autonumber', Made: 'createdTime', Changed: 'modifiedTime', 'Made by': 'createdBy', 'Changed by': 'modifiedBy',
    Summary: 'longText', 'Something new': 'longText', Tasks: 'link', 'Hidden link': 'longText', Parent: 'link', 'Task names': 'lookup', Hours: 'rollup', 'How many': 'count', 'With tax': 'formula', Label: 'formula', Deadline: 'formula',
    'All hours': 'rollup', Twice: 'formula', Backwards: 'longText', 'Of that': 'formula', Median: 'longText', 'More than that': 'longText',
  });
  for (const gone of ['Secret word', 'Go', 'Edit']) expect(content['Projects']!.types).not.toHaveProperty(gone);
  const [house, roof] = content['Projects']!.records;
  expect(house).toMatchObject({
    Name: 'House', Notes: 'One\nTwo', Page: 'https://example.com', Mail: 'a@example.com', Phone: '+49 30 123', Budget: 1200.5, Share: 40, Stars: 4, Active: true, Start: '2026-02-01', Meeting: '2026-02-01T09:30:00.000Z', Effort: 90_000,
    State: 'Open', Tags: ['Red', 'Wide'], Team: ['Ada', 'Ben'], Key: '11111111-2222-3333-4444-555555555555', No: 5, Made: '2025-01-05T08:00:00.123Z', Changed: '2025-03-01T08:00:00.000Z', 'Made by': 'Ada', 'Changed by': 'Ben',
    Summary: 'A house', 'Something new': 'blue', 'Hidden link': 'Far away, Farther', Backwards: 'esuoH', Median: '0.8', 'More than that': '1.8', Hours: 5.5, 'All hours': 5.5, Twice: 11, 'With tax': 1428.6, Label: 'HO-on',
  });
  expect(JSON.stringify(house!['Tasks'])).toMatch(/Draw.*Build/);
  expect(roof).toMatchObject({ Name: 'Roof', No: 6, 'Made by': 'Ben' });
  for (const empty of ['Stars', 'Active', 'Tags', 'Papers', 'Budget']) expect(roof).not.toHaveProperty(empty);
  expect(JSON.stringify(roof!['Parent'])).toContain('House');
  expect(content['Tasks']!.records.map((one) => [one['Task'], JSON.stringify(one['Project']).includes('House')])).toEqual([['Draw', true], ['Build', true]]);

  const report = await steps.report(state.baseId!);
  expect(report.counts).toEqual(expect.arrayContaining([
    { what: 'tables', there: 2, here: 2 }, { what: 'records', there: 4, here: 4 }, { what: 'files', there: 1, here: 1 },
    // A password, a button and a form; a form and a view without its fields; the links into a table that isn't there.
    { what: 'fields', there: 46, here: 43 }, { what: 'views', there: 6, here: 4 }, { what: 'links', there: 5, here: 3 },
  ]));
  expect(report.compared.map(({ where, different }) => [where, different])).toEqual(expect.arrayContaining([['Projects / Hours', 0], ['Projects / Label', 0], ['Projects / Deadline', 0], ['Tasks / Budget there', 0]]));
  expect(report.compared.filter(({ different }) => different > 0)).toEqual([]);
  expect(whyOf(report, 'Projects / Secret word')).toEqual(['missing: Passwords stay in Baserow. They were not even asked for']);
  expect(whyOf(report, 'Projects / Made')).toEqual(['changed: It showed everybody the time where they are. Here all see it in the time zone that was chosen for the base']);
  expect(whyOf(report, 'Projects / Meeting')).toEqual([]);
  expect(whyOf(report, 'Projects / Backwards')[0]).toMatch(/no counterpart for “reverse”/);
  expect(whyOf(report, 'Projects / More than that')[0]).toMatch(/only text here/);
  expect(report.left.find(({ where }) => where === 'Projects / Backwards')?.original).toContain("reverse(field('Name'))");
  // Whoever has the same address is the same person, and the others stay as names.
  expect(whyOf(report, 'Ben')[0]).toMatch(/no account/);
  expect(whyOf(report, 'Ada')).toEqual([]);
  expect(whyOf(report, 'Projects / By budget')[0]).toMatch(/shows all records/);
  // Nobody asked for the passwords.
  const rows = server.asked.filter(({ path, query }) => path === '/api/database/rows/table/101/' && query.get('size') !== '1');
  expect(rows.length).toBeGreaterThan(0);
  for (const { query } of rows) expect(query.get('exclude')?.split(',')).toContain('field_23');
});

it('brings the default values that are said, and says which one does not fit', async () => {
  const { url } = await it_.baserow(inStudio);
  const { baseId } = await it_.start({ address: url, login: SIGNED_IN, name: 'With default values' });
  const { tables } = await steps.must('GET', `/bases/${baseId}`);
  const { id, fields } = tables.find((table: { name: string }) => table.name === 'Projects');
  const { records: [made] } = await steps.must('POST', `/bases/${baseId}/tables/${id}/records`, { records: [{ fields: {} }] });
  const cells = Object.fromEntries(fields.map((field: { id: string; name: string }) => [field.name, made.fields[field.id]]));
  expect(cells).toMatchObject({ Name: 'New one', Budget: 12.5, Active: true, State: { name: 'Done' } });
  expect([cells['Tags'] ?? null, cells['Share'] ?? null]).toEqual([null, null]);
  expect(whyOf(await steps.report(baseId!), 'Projects / Tags').filter((why) => why.includes('default value'))).toHaveLength(1);
});

it('brings the views with their order, groups and columns', async () => {
  const { url } = await it_.baserow(inStudio);
  const { baseId } = await it_.start({ address: url, login: SIGNED_IN, name: 'With views' });
  const { name, tables } = await steps.must('GET', `/bases/${baseId}`);
  expect(name).toBe('With views');
  const table = tables.find((one: any) => one.name === 'Projects');
  const id = (wanted: string): string => table.fields.find((one: any) => one.name === wanted).id;
  expect(table.views.map((view: any) => [view.name, view.config.type])).toEqual([['By budget', 'grid'], ['Board', 'kanban'], ['Days', 'calendar'], ['Cards', 'gallery']]);
  expect(table.views[0].config).toMatchObject({ sort: [{ fieldId: id('Budget'), direction: 'desc' }], group: [{ fieldId: id('State'), direction: 'asc' }], rowHeight: 'tall' });
  expect(table.views[0].config.fields.slice(0, 2)).toEqual([{ fieldId: id('Name'), hidden: false, width: 300 }, { fieldId: id('Page'), hidden: true, width: 200 }]);
  const report = await steps.report(baseId!);
  expect(whyOf(report, 'Projects / Lost')[0]).toMatch(/^missing/);
  expect(whyOf(report, 'Projects / Ask')[0]).toMatch(/^missing: Forms/);
});

it('a token reads less, and the report says so', async () => {
  const server = await it_.baserow(inStudio);
  const { body } = await it_.look({ address: server.url, login: BY_TOKEN });
  expect(body.databases).toEqual([{ id: 50, name: 'Database 50', workspace: null, tables: 2 }]);
  const state = await it_.start({ address: server.url, login: BY_TOKEN });
  expect(state.status).toBe('ready');
  const report = await steps.report(state.baseId!);
  expect(whyOf(report, 'Database 50').join('\n')).toMatch(/token doesn’t read views/);
  // Without addresses nobody can be matched.
  expect(whyOf(report, 'Ada')[0]).toMatch(/no account/);
  expect(server.asked.some(({ path }) => path.includes('/views/') || path.includes('/user/'))).toBe(false);
});

it('fetches files without the login, and from other servers only if somebody agreed', async () => {
  const other = await it_.baserow(inStudio);
  const server = await it_.baserow((url) => studio({ plan: `${url}/media/plan.txt`, elsewhere: `${other.url}/media/plan.txt` }));
  const start = (more: object) => it_.start({ address: server.url, login: SIGNED_IN, ...more });
  const papers = async (baseId: string) => (await steps.content(baseId))['Projects']!.records[0]!['Papers'] as unknown[];
  await it_.allow([server, other].map(({ port }) => ({ host: '127.0.0.1', port })));
  const without = await start({});
  expect(await papers(without.baseId!)).toHaveLength(1);
  expect(whyOf(await steps.report(without.baseId!), 'Projects / Papers')[0]).toMatch(/not chosen/);
  expect(other.asked).toEqual([]);
  // It says 3 bytes and has 5.
  expect(whyOf(await steps.report((await start({ fileHosts: [other.host] })).baseId!), 'Projects / Papers')[0]).toMatch(/larger than it should be/);
  expect(other.asked.length).toBeGreaterThan(0);
  for (const { path, authorization } of [...server.asked, ...other.asked]) if (path.startsWith('/media/')) expect(authorization).toBeUndefined();
});

it('keeps the login nowhere', async () => {
  const { url } = await it_.baserow(inStudio);
  for (const login of [SIGNED_IN, BY_TOKEN]) expect((await it_.start({ address: url, login })).status).toBe('ready');
  await running.parts.moving.settled();
  const all = everythingIn(it_.data);
  expect(all).toContain('esuoH');
  for (const secret of [TOKEN, ACCOUNT.password, 'session-1', 'refresh-1']) expect(all).not.toContain(secret);
  expect(existsSync(join(it_.data, 'moving')) ? readdirSync(join(it_.data, 'moving')) : []).toEqual([]);
}, 30_000);
