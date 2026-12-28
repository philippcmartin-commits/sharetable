import { beforeAll, expect, it } from 'vitest';
import type { DependencyItem, DependencySide, Id } from '@sharetable/shared';
import { house } from '../syncs/house.ts';
import type { Copy, House } from '../syncs/house.ts';
import { asked, lines } from './asked.ts';

let h: House;
let copy: Copy;
let link: Id<'field'>;
let person: Id<'field'>;
const inWork = (id: string, who?: string) => asked(h.work.must, h.work.base)(id, who);
const inClients = (id: string, who?: string) => asked(h.work.must, h.clients)(id, who);
const syncIn = ({ groups }: DependencySide): DependencyItem | undefined => groups.find(({ kind }) => kind === 'sync')?.items[0];
beforeAll(async () => {
  h = await house();
  const { work } = h;
  const people = await h.table(work.base, 'People', [{ name: 'Person', type: 'text', options: {} }]);
  [person] = people.fields as [Id<'field'>];
  link = await h.field(work.base, work.tasks, { name: 'Owner', type: 'link', options: { tableId: people.id } });
  copy = await h.sync([work.name, work.hours, link], { back: [work.name], conditions: { match: 'all', items: [{ fieldId: work.hours, operator: 'isNotEmpty' }] } });
  await work.person('eve', 'owner'); await work.person('carl', 'creator');
  await h.grant(await work.person('cleo', null), h.clients, 'viewer');
  await work.signIn('cleo');
});

it('from the source: where it goes, what decides, and the name of linked records', async () => {
  const { work } = h;
  expect(lines((await inWork(work.name)).usedBy)).toEqual(['table Tasks: ', 'field Tasks: linkedName', 'sync source Name in Tasks: synced']);
  expect(lines((await inWork(work.hours)).usedBy)).toEqual(['sync source Hours in Tasks: synced, condition']);
  expect(lines((await inWork(person)).usedBy)).toContain('sync source Owner in Tasks: linkedName');
  expect(syncIn((await inWork(work.hours)).usedBy)).toEqual({
    kind: 'sync', id: copy.id, side: 'source', roles: ['synced', 'condition'], goesBack: false, field: { id: copy.of(work.hours), name: 'Hours' }, other: { baseId: h.clients, baseName: 'Clients', tableId: copy.tableId, tableName: 'Tasks' },
  });
  // Changes in the copy come back, so there it is made of it as well.
  expect(syncIn((await inWork(work.name)).uses)).toMatchObject({ goesBack: true });
  expect((await inWork(work.hours)).uses.count).toBe(0);
});
it('from the copy: the field it comes from', async () => {
  const { work } = h;
  expect(lines((await inClients(copy.of(work.hours))).uses)).toEqual(['sync copy Hours in Tasks: synced']);
  expect(lines((await inClients(copy.of(work.hours))).usedBy)).toEqual([]);
  expect(syncIn((await inClients(copy.of(work.name))).usedBy)).toMatchObject({ side: 'copy', goesBack: true, field: { id: work.name } });
});
it('the other base only by its name for people who can open it, and the sync itself only for people who have it in a list', async () => {
  const { work } = h;
  // Eve manages the access to the source and has nothing in the other base.
  expect(await inWork(work.hours, 'eve')).toMatchObject({ usedBy: { count: 1, hidden: false, groups: [{ items: [{ roles: ['synced', 'condition'], other: null, field: null }] }] } });
  expect(JSON.stringify(await inWork(work.hours, 'eve'))).not.toMatch(/Clients|app\w{14}|tbl\w{14}.*tbl\w{14}/);
  // Carl builds there without that right: he hears that there is something.
  expect((await inWork(work.hours, 'carl')).usedBy).toEqual({ count: 0, groups: [], hidden: true });
  expect((await work.must('carl', 'GET', `${work.inBase}/uses?id=${work.hours}`)).warnings).toEqual(['Something that you can’t see uses this, or may use it.']);
  // Cleo sees the copy, and that it is one. Where it comes from she doesn't learn.
  const { uses } = await inClients(copy.of(work.hours), 'cleo');
  expect(uses).toEqual({ count: 1, hidden: false, groups: [{ kind: 'sync', count: 1, hasMore: false, items: [{ kind: 'sync', id: copy.id, side: 'copy', roles: ['synced'], goesBack: false, other: null, field: null }] }] });
  // Somebody who can read both ends knows of the field going along, but not of the conditions.
  await h.grant(await work.person('max', 'viewer'), h.clients, 'viewer');
  await work.signIn('max');
  expect(lines((await inWork(work.hours, 'max')).usedBy)).toEqual(['sync source Hours in Tasks: synced']);
  expect((await work.must('ada', 'GET', `/bases/${h.clients}/uses?id=${copy.of(work.hours)}`)).warnings).toEqual([expect.stringMatching(/^A sync fills this field from “Tasks” in “Work”/)]);
});

it('the conditions only to people who see all fields in them', async () => {
  const { work } = h;
  const [plain, secret] = [await h.field(work.base, work.tasks, { name: 'Plain', type: 'number', options: { precision: 0 } }), await h.field(work.base, work.tasks, { name: 'Secret', type: 'number', options: { precision: 0 } })];
  await h.sync([work.name, plain], { conditions: { match: 'all', items: [plain, secret].map((fieldId) => ({ fieldId, operator: 'isNotEmpty' })) } });
  // Rules count for an owner only where a lower role on the table takes the access away.
  const user = await work.person('gil', 'owner');
  await work.must('ada', 'PUT', `${work.inBase}/access`, { principal: { type: 'user', id: user }, scope: { level: 'table', id: work.tasks }, role: 'creator' });
  await work.signIn('gil');
  const told = async (): Promise<[unknown, boolean]> => { const { usedBy } = await inWork(plain, 'gil'); const item = syncIn(usedBy); return [item?.kind === 'sync' && item.roles, usedBy.hidden]; };
  expect(await told()).toEqual([['synced', 'condition'], false]);
  await work.must('ada', 'PUT', `${work.inBase}/field-rules`, { principal: { type: 'user', id: user }, fieldId: secret, access: 'hidden' });
  await work.signIn('gil');
  expect(await told()).toEqual([['synced'], true]);
});

it('a link that follows names, from both ends, and to nobody who can\'t see the other field', async () => {
  const names = copy.of(link);
  const { fieldId } = await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/names`, { namesFieldId: names, table: { name: 'Our people' }, makes: true, name: 'Person here', withReverse: false });
  await h.settled();
  expect(lines((await inClients(names)).usedBy)).toEqual(['field Person here: followedNames']);
  expect(lines((await inClients(fieldId)).uses)).toEqual(expect.arrayContaining(['field Owner: followedNames', 'field Name: linkedName']));
  const dora = await h.work.person('dora', null);
  await h.grant(dora, h.clients, 'viewer');
  await h.work.must('ada', 'PUT', `/bases/${h.clients}/field-rules`, { principal: { type: 'user', id: dora }, fieldId: names, access: 'hidden' });
  await h.work.signIn('dora');
  const { uses } = await inClients(fieldId, 'dora');
  expect([lines(uses), JSON.stringify(uses).includes(names), JSON.stringify(uses).includes('followedNames')]).toEqual([['field Name: linkedName'], false, false]);
  await h.work.must('ada', 'DELETE', `${h.syncsOf(h.clients)}/${copy.id}/names/${fieldId}`);
  expect(lines((await inClients(names)).usedBy)).not.toContain('field Person here: followedNames');
});
