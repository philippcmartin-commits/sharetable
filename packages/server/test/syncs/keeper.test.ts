import type { Id, SyncOffer } from '@sharetable/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { House } from './house.ts';

/** Max manages access in both bases, but with roles that leave out one right each. Owners have them all, so they would hide what is not asked. */
let h: House;
let max: Id<'user'>;
const roles = new Map<string, string>();
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
beforeAll(async () => {
  h = await house();
  const { work } = h;
  await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 1 });
  max = await work.person('max', 'owner');
  for (const [name, ...without] of [['all'], ['reads', 'record.update', 'record.create'], ['keepsIn', 'export'], ['noCreate', 'record.create'], ['noDelete', 'record.delete'], ['noStructure', 'schema.manage'], ['noAccess', 'access.manage']]) {
    roles.set(name!, (await work.must('ada', 'POST', '/roles', { name: `Role ${name}`, rank: 70, permissions: ALL.filter((one) => !without.includes(one)) })).id);
  }
});
const become = async (inSource: string, inCopy = 'all') => {
  await h.grant(max, h.work.base, roles.get(inSource)!);
  await h.grant(max, h.clients, roles.get(inCopy)!);
  await h.work.signIn('max');
};
beforeEach(() => become('all'));
const name = (goesBack: boolean) => ({ fields: [{ fieldId: h.work.name, goesBack }] });
const make = (more: object) => h.work.send('max', 'POST', h.syncsOf(h.clients), { sourceTableId: h.work.tasks, ...name(false), ...more });
const at = (id: string) => `${h.syncsOf(h.clients)}/${id}`;

describe('a keeper who may read but not edit the source', () => {
  it('can only make a sync in which nothing goes back', async () => {
    await become('reads');
    await refused(make(name(true)), 'notAllowed', /to edit every field that goes back/);
    expect((await make(name(false))).status).toBe(200);
    await h.settled();
  });
  it('can\'t change one so that a field goes back', async () => {
    const { id } = await h.sync([h.work.name], { who: 'max' });
    await become('reads');
    await refused(h.work.send('max', 'PATCH', at(id), name(true)), 'notAllowed', /to edit every field that goes back/);
    expect((await h.view(id)).fields).toMatchObject([{ goesBack: false }]);
  });
  it('doesn\'t keep one running in which a field goes back, and nothing is written into the source', async () => {
    const copy = await h.sync([h.work.name], { who: 'max', back: [h.work.name] });
    await become('reads');
    const [row] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, row!.id, { [copy.of(h.work.name)]: 'Written with a right that is gone' });
    await h.settled();
    expect(await h.view(copy.id, h.clients, 'max')).toMatchObject({ state: 'paused', reason: 'keeper', missing: ['sourceEdit'] });
    expect(await h.column(h.work.base, h.work.tasks, h.work.name)).toEqual(['Poster']);
    await refused(h.work.send('max', 'POST', `${at(copy.id)}/resume`), 'notAllowed');
    await refused(h.work.send('max', 'POST', `${at(copy.id)}/takeOver`), 'notAllowed');
  });
});

describe('every other right', () => {
  it.each([
    ['keepsIn', {}, 'sourceExport', /to export the source table/], ['noCreate', { mayCreate: true }, 'sourceCreate', /to create records in the source/],
    ['noDelete', { mayDelete: true }, 'sourceDelete', /to delete records in the source/], ['noStructure', { mayAddOptions: true }, 'sourceStructure', /to change the fields of the source/],
  ])('of the source is needed to make one and in every round (%s)', async (role, wish, lack, words) => {
    const { id } = await h.sync([h.work.name], { who: 'max', ...wish });
    await become(role);
    await refused(make(wish), 'notAllowed', words);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(await h.view(id, h.clients, 'max')).toMatchObject({ state: 'paused', reason: 'keeper', missing: [lack] });
  });
  it.each([['noStructure', 'copyStructure'], ['noAccess', 'copyAccess']])('of the base of the copy is asked in every round (%s)', async (role, lack) => {
    const { id } = await h.sync([h.work.name], { who: 'max' });
    await become('all', role);
    expect((await make({})).status).toBe(403);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(await h.view(id, h.work.base, 'max')).toMatchObject({ state: 'paused', reason: 'keeper', missing: [lack] });
  });
  it('is named beforehand, also that some records are hidden', async () => {
    await become('noAccess');
    await h.work.must('ada', 'PUT', `/bases/${h.work.base}/record-rules`, { principal: { type: 'user', id: max }, tableId: h.work.tasks, records: { match: 'all', items: [{ fieldId: h.work.hours, operator: 'gt', value: 5 }] } });
    const offer: SyncOffer = await h.work.must('max', 'GET', `${h.tableOf(h.work.base, h.work.tasks)}/syncOffer?into=${h.clients}`);
    expect(offer.missing).toEqual(['sourceAccess', 'sourceRecords']);
  });
});
