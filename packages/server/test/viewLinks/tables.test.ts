import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id, SharedTable } from '@toastable/shared';
import { when } from '../pages/studio.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';
import { HIDDEN } from './shop.ts';

/** Tables by link in one step: all of it or nothing, with the rights of the person, and afterwards an interface like any other. */
let s: Helpers;
let at: string;
beforeAll(async () => {
  s = await helpers();
  at = `${s.inBase}/table-links`;
  await s.person('dora', 'creator');
}, 60_000);
type Asked = Record<string, unknown>;
const jobs = (more: object = {}): Asked => ({ name: 'Jobs for helpers', tables: [{ tableId: s.tasks, fieldIds: [s.name, s.stage, s.total, s.assignee] }], ...more });
const all = { mayChange: true, mayCreate: true, mayDelete: true };
const preview = async (asked: Asked, who = 'ada') => { await s.confirm(who); return s.send(who, 'POST', `${at}/preview`, asked); };
const share = async (asked: Asked, more: object = {}, who = 'ada') => {
  const { body } = await preview(asked, who);
  return s.send(who, 'POST', at, { ...asked, version: body?.version ?? 'none', expiresAt: null, ...more });
};
/** Everything that is made by it. */
const stored = () => ['interfaces', 'pages', 'view_links', 'view_link_pages'].map((name) => Number(s.db.prepare(`SELECT count(*) AS n FROM ${name}`).get()?.['n']));
const pagesOf = async (secret: string) => (await s.open(secret)).body.pages as { id: Id<'page'>; name: string; type: string }[];
const viewWith = async (more: object) => (await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'V', config: { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'tall', ...more } })).id as string;

describe('sharing a table in one step', () => {
  it('says what strangers could read and change, and makes nothing yet', async () => {
    const before = stored();
    const { body, status } = await preview(jobs(all));
    expect(status).toBe(200);
    const [table] = body.tables as SharedTable[];
    expect(table).toMatchObject({ name: 'Tasks', pages: [], changes: { fields: ['Name', 'Stage'], create: true, delete: true } });
    expect(table?.fields.map(({ name }) => name)).toEqual(['Name', 'Stage', 'Total', 'Person']);
    expect(stored()).toEqual(before);
    expect((await preview(jobs())).body.tables[0].changes).toEqual({ fields: [], create: false, delete: false });
  });
  it('makes an interface with a list and a page for one record, publishes it and gives the link', async () => {
    const made = await share(jobs(all), { password: 'harbour-crane-19' });
    expect(made.status).toBe(200);
    const { interfaceId, id, secret } = made.body;
    const { pass, pages } = (await s.open(secret, { password: 'harbour-crane-19' })).body;
    expect(pages.map(({ name, type }: Record<string, string>) => [name, type])).toEqual([['Tasks', 'list'], ['Record in Tasks', 'record']]);
    const [list, record] = pages;
    const shown = await s.look(secret, list.id, { pass });
    expect(shown.body.config.source).toMatchObject({ detailPageId: record.id, allowComments: false });
    expect(shown.body.parts[0].table.fields.map((field: { id: string }) => field.id)).toEqual([s.name, s.stage, s.total, s.assignee]);
    for (const pageId of [list.id, record.id]) {
      expect((await s.write(secret, s.roof, { [s.name]: 'Roof' }, { pageId, pass })).status).toBe(200);
      expect((await s.write(secret, s.roof, { [s.notes]: 'x' }, { pageId, pass, version: 'x' })).code).toBe('notFound');
    }
    const { body } = await s.create(secret, { [s.name]: 'Shed' }, { pageId: list.id, pass });
    expect((await s.drop(secret, body.record.id, { pageId: record.id, pass })).status).toBe(200);
    // From here on it is one like any other.
    const { links } = await s.must('ada', 'GET', `${s.all}/${interfaceId}/view-links`);
    expect(links).toMatchObject([{ id, name: 'Jobs for helpers', isOn: true, mayChange: true, mayDelete: true, hasPassword: true, problem: null }]);
    const { action, details } = s.db.prepare('SELECT action, details FROM audit_log WHERE target_id = ?').get(id) as { action: string; details: string };
    expect([action, JSON.parse(details)]).toMatchObject(['createTableLink', { interfaceId, tables: [s.tasks], ...all }]);
    expect(details).not.toContain('crane');
  });
  it('shares no field and no table that is added later', async () => {
    const { body: { secret } } = await share(jobs());
    const added = await s.field(s.tasks, 'Added later', 'text');
    const [list] = await pagesOf(secret);
    expect((await s.look(secret, list!.id)).text).not.toContain(added);
    expect((await s.records(secret, {}, { pageId: list!.id })).text).not.toContain(added);
  });
  it('takes the records, the order and the look of a view', async () => {
    const viewId = await viewWith({ filter: when(s.name, 'isNot', `${HIDDEN} job`), sort: [{ fieldId: s.name, direction: 'desc' }, { fieldId: s.price, direction: 'asc' }], group: [{ fieldId: s.stage, direction: 'asc' }] });
    const { body: { secret } } = await share(jobs({ tables: [{ tableId: s.tasks, viewId, fieldIds: [s.name, s.stage] }], ...all }));
    const [list] = await pagesOf(secret);
    const shown = await s.look(secret, list!.id);
    expect(shown.body.config.layout).toEqual({ as: 'grid', group: [{ fieldId: s.stage, direction: 'asc' }], rowHeight: 'tall' });
    // A field that isn't chosen doesn't even give the order.
    expect(shown.body.config.source.sort).toEqual([{ fieldId: s.name, direction: 'desc' }]);
    expect((await s.records(secret, {}, { pageId: list!.id })).text).not.toContain(HIDDEN);
    expect((await s.write(secret, s.other, { [s.name]: 'x' }, { pageId: list!.id, version: 'x' })).code).toBe('notFound');
  });
  it('lets a link field be changed only if its table is shared as well, and then only to what is shown', async () => {
    const both = (tables: object[]) => jobs({ tables, ...all });
    const task = { tableId: s.tasks, fieldIds: [s.name, s.site] };
    const alone = (await share(both([task]))).body;
    const [list] = await pagesOf(alone.secret);
    expect((await s.choices(alone.secret, 'ha', { pageId: list!.id })).code).toBe('notAllowed');
    expect((await s.write(alone.secret, s.roof, { [s.site]: [] }, { pageId: list!.id, version: 'x' })).code).toBe('notAllowed');
    const together = (await share(both([task, { tableId: s.clients, fieldIds: [s.client] }]))).body;
    const pages = await pagesOf(together.secret);
    expect((await s.choices(together.secret, 'ha', { pageId: pages.find(({ name }) => name === 'Tasks')!.id })).body.choices).toHaveLength(2);
    // Without its name field nobody chose to share the names.
    const nameless = (await share(both([task, { tableId: s.clients, fieldIds: [s.budget] }]))).body;
    const at = { pageId: (await pagesOf(nameless.secret)).find(({ name }) => name === 'Tasks')!.id };
    expect((await s.choices(nameless.secret, 'ha', at)).code).toBe('notAllowed');
    expect((await s.write(nameless.secret, s.roof, { [s.site]: [] }, { ...at, version: 'x' })).code).toBe('notAllowed');
  });
});

describe('it is refused', () => {
  const refuses = async (asked: Asked, code: string, words?: RegExp, who = 'ada', more: object = {}) => {
    const before = stored();
    const answer = await share(asked, more, who);
    expect([answer.code, stored()]).toEqual([code, before]);
    if (words) expect(answer.body.error.message).toMatch(words);
  };
  it('without the right to share, the password, a switch or a right that publishing needs', async () => {
    await refuses(jobs(), 'notAllowed', undefined, 'dora');
    const dora = { principal: { type: 'user', id: s.people.get('dora') }, scope: { level: 'base', id: s.base }, permission: 'interface.share' };
    await s.must('ada', 'PUT', `${s.inBase}/permissions`, dora);
    await s.signIn('dora');
    s.clock.ms += 60 * 60_000;
    for (const path of [at, `${at}/preview`]) expect((await s.send('ada', 'POST', path, { ...jobs(), ...(path === at ? { version: 'x', expiresAt: null } : {}) })).code).toBe('passwordNeeded');
    s.setting('viewLinksMayChange', false);
    await refuses(jobs(all), 'notAllowed', /switched off for the whole installation/);
    expect((await share(jobs())).status).toBe(200);
    s.setting('viewLinksMayChange', true);
    s.setting('viewLinks', false);
    await refuses(jobs(), 'notAllowed', /switched off/);
    s.setting('viewLinks', true);
    // With the right to share, but not to see every record.
    expect((await share(jobs(), {}, 'dora')).status).toBe(200);
    await s.recordRule('dora', s.tasks, when(s.name, 'is', 'Roof'));
    await refuses(jobs(), 'notAllowed', /see all records/, 'dora', { despiteRules: true });
    await s.dropRules();
    await s.fieldRule('dora', s.name, 'readOnly');
    expect((await preview(jobs({ mayChange: true }), 'dora')).body.tables[0].changes.fields).toEqual(['Stage']);
    await s.dropRules();
  });
  it('for what isn’t there, in the same words as for what the person can’t see', async () => {
    const without = (error: { message: string }) => error.message;
    const messageOf = async (tables: object[], who = 'ada') => without((await preview(jobs({ tables }), who)).body.error);
    const none = await messageOf([{ tableId: newId('table'), fieldIds: [s.name] }]);
    expect(none).toMatch(/does not exist, or that you cannot see/);
    const noField = await messageOf([{ tableId: s.tasks, fieldIds: [newId('field')] }]);
    await s.fieldRule('dora', s.notes, 'hidden');
    expect(await messageOf([{ tableId: s.tasks, fieldIds: [s.notes] }], 'dora')).toBe(noField);
    expect(await messageOf([{ tableId: s.tasks, fieldIds: [s.client] }])).toBe(noField);
    await s.dropRules();
    const personal = (await s.must('dora', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'Mine', personal: true, config: { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' } })).id;
    const noView = await messageOf([{ tableId: s.tasks, viewId: newId('view'), fieldIds: [s.name] }]);
    expect(await messageOf([{ tableId: s.tasks, viewId: personal, fieldIds: [s.name] }])).toBe(noView);
  });
  it('for a view that shows each person their own records', async () => {
    const viewId = await viewWith({ filter: { match: 'all', items: [{ fieldId: s.assignee, operator: 'is', value: { actor: 'currentUser' } }] } });
    await refuses(jobs({ tables: [{ tableId: s.tasks, viewId, fieldIds: [s.name] }] }), 'invalidValue', /each person their own records/);
  });
  it('if rules for certain people are there that nobody has heard of, or something changed since the look', async () => {
    await s.fieldRule('dora', s.notes, 'hidden');
    expect((await s.must('ada', 'GET', at)).ruledFields).toEqual([s.notes]);
    await refuses(jobs(), 'invalidValue', /access rules/);
    expect((await preview(jobs())).body.tables[0].hasOtherRules).toBe(true);
    await s.dropRules();
    const { version } = (await preview(jobs())).body;
    const formula = (text: string) => s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.total}`, { field: { type: 'formula', options: { formula: text } } });
    await formula(`{${s.price}} * 3`);
    await refuses(jobs(), 'conflict', /Look at it again/, 'ada', { version });
    // Neither with more than what was looked at.
    await refuses(jobs(all), 'conflict', undefined, 'ada', { version: (await preview(jobs())).body.version });
    await formula(`{${s.price}} * 2`);
  });
  it('with a table or field twice, or with deleting but without changing', async () => {
    const [one] = jobs()['tables'] as [object];
    await refuses(jobs({ tables: [one, one] }), 'invalidRequest');
    await refuses(jobs({ tables: [{ tableId: s.tasks, fieldIds: [s.name, s.name] }] }), 'invalidRequest');
    await refuses(jobs({ mayDelete: true }), 'invalidRequest');
  });
});

it('the list says which interfaces share a table already, only to those who may share', async () => {
  await s.linkFor();
  const { interfaces } = await s.must('ada', 'GET', at);
  expect(interfaces).toContainEqual({ id: s.portal, name: 'Portal', tableIds: [s.tasks], isOpen: expect.any(Boolean) });
  expect((await s.send('guest', 'GET', at)).status).not.toBe(200);
});
