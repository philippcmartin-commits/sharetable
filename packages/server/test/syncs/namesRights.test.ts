import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** Max keeps a sync whose names are linked to a table of the copy's base. He manages access in both bases, but with a role of his own in that one table. */
let h: House;
let max: Id<'user'>;
let firms: Id<'table'>;
let firm: Id<'field'>;
let link: Id<'field'>;
let elm: Id<'record'>;
let copy: Copy;
let own: Id<'table'>;
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
const limit = async (role: string, table: string = own) => {
  await h.work.must('ada', 'PUT', `/bases/${h.clients}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: table }, role });
  await h.work.signIn('max');
};
const roleWithout = async (...without: string[]): Promise<string> => (await h.work.must('ada', 'POST', '/roles', { name: `Without ${without.join()}`, rank: 60, permissions: ALL.filter((one) => !without.includes(one)) })).id;
const path = () => `${h.syncsOf(h.clients)}/${copy.id}`;
const ask = (who: string, more: object = {}) => h.work.send(who, 'POST', `${path()}/names`, { namesFieldId: copy.of(link), table: { id: own }, makes: true, name: 'Client', ...more });
const here = async () => (await h.rows(h.clients, own)).map(({ fields }) => Object.values(fields)[0]);

beforeEach(async () => {
  h = await house();
  const made = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
  [firms, firm] = [made.id, made.fields[0]!];
  link = await h.field(h.work.base, h.work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
  elm = await h.work.add(firms, { [firm]: 'Elm' });
  await h.work.add(h.work.tasks, { [h.work.name]: 'Poster', [link]: [elm] });
  max = await h.work.person('max', null);
  const role = (await h.work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL })).id;
  for (const base of [h.work.base, h.clients]) await h.grant(max, base, role);
  await h.work.signIn('max');
  copy = await h.sync([h.work.name, link], { who: 'max' });
  own = (await h.table(h.clients, 'My clients', [{ name: 'Name', type: 'text', options: {} }])).id;
});

describe('whoever links names to a table', () => {
  it('needs there what the sync will do there, and learns nothing of a table that is closed', async () => {
    await limit(await roleWithout('record.create'));
    await refused(ask('max'), 'notAllowed', /to see all records of the table that names are linked to/);
    await limit('none');
    const [closed, unknown] = [await ask('max'), await ask('max', { table: { id: own.replace(/.{6}$/, 'zzzzzz') } })];
    expect([closed.status, closed.body]).toEqual([404, unknown.body]);
    await limit(await roleWithout('record.update'), copy.tableId);
    await limit('editor');
    await refused(ask('max'), 'notAllowed');
    expect([(await h.view(copy.id)).names, await here()]).toEqual([[], []]);
  });
  it('needs sight of all records there, because a link says that one is there', async () => {
    const name = (await h.work.must('ada', 'GET', `/bases/${h.clients}`)).tables.find(({ id }: { id: string }) => id === own).primaryFieldId;
    await limit('editor');
    await h.work.must('ada', 'PUT', `/bases/${h.clients}/record-rules`, { principal: { type: 'user', id: max }, tableId: own, records: { match: 'all', items: [{ fieldId: name, operator: 'is', value: 'Oak' }] } });
    await h.work.signIn('max');
    await refused(ask('max', { makes: false }), 'notAllowed', /to see all records of the table that names are linked to/);
  });
  it('needs no right to make records if none are made', async () => {
    await limit(await roleWithout('record.create'));
    expect((await ask('max', { makes: false })).status).toBe(200);
  });
  it('needs all that the sync needs in the source, too', async () => {
    await h.work.person('eva', null);
    const eva = String(h.work.db.prepare("SELECT id FROM users WHERE name LIKE 'eva%' COLLATE NOCASE").get()?.['id']);
    await h.grant(eva, h.clients, 'owner');
    await h.work.signIn('eva');
    await refused(ask('eva'), 'notAllowed', /manage access to the source table/);
  });
  it('is told if some people can see the names only there', async () => {
    const mia = await h.work.person('mia', null);
    await h.grant(mia, h.clients, 'viewer');
    await h.work.must('ada', 'PUT', `/bases/${h.clients}/field-rules`, { fieldId: copy.of(link), principal: { type: 'user', id: mia }, access: 'hidden' });
    expect((await ask('ada')).body.warnings).toEqual([expect.stringMatching(/cannot see all names/)]);
    // The link itself says nothing about the hidden field to them.
    await h.work.signIn('mia');
    const { tables } = await h.work.must('mia', 'GET', `/bases/${h.clients}`);
    expect(tables.find(({ id }: { id: string }) => id === copy.tableId).sync.names).toEqual([]);
    expect((await h.work.must('ada', 'GET', `/bases/${h.clients}`)).tables.find(({ id }: { id: string }) => id === copy.tableId).sync.names).toHaveLength(1);
  });
});

describe('a link that follows names', () => {
  const lose = async (role: string, table?: string) => {
    expect((await ask('max')).status).toBe(200);
    await h.settled();
    await limit(role, table);
    await h.work.change(elm, { [firm]: 'Written with a right that is gone' }, 'ada', firms);
    await h.settled();
    expect(await h.view(copy.id, h.clients, 'max')).toMatchObject({ state: 'paused', reason: 'keeper', missing: ['copyRecords'] });
    expect(await here()).toEqual(['Elm']);
  };
  it('writes nothing any more once the keeper may not make records there', async () => { await lose(await roleWithout('record.create')); });
  it('writes nothing any more once the table is closed to the keeper', async () => { await lose('none'); });
  it('writes nothing any more once the keeper may not change the copy', async () => { await lose(await roleWithout('record.update'), copy.tableId); });
  it('goes on with the rights of whoever takes the sync over', async () => {
    await lose('none');
    await refused(h.work.send('max', 'POST', `${path()}/resume`), 'notAllowed');
    await h.work.must('ada', 'POST', `${path()}/takeOver`);
    await h.settled();
    expect(await here()).toEqual(['Written with a right that is gone']);
  });
});
