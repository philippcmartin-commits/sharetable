import { newId } from '@sharetable/shared';
import type { Id, SyncOffer } from '@sharetable/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let max: Id<'user'>;
let mia: Id<'user'>;
let secret: string;
const at = (copy: Copy, what = '', base: string = h.clients) => `${h.syncsOf(base)}/${copy.id}${what}`;
const rights = (id: string, base: string, role: string) => h.grant(id, base, role);
const fieldRule = (fieldId: string, access: string) => h.work.must('ada', 'PUT', `/bases/${h.work.base}/field-rules`, { fieldId, principal: { type: 'user', id: max }, access });

beforeAll(async () => {
  h = await house();
  const { work } = h;
  // Max works in both bases, Mia only in the one of the copy.
  max = await work.person('max', 'owner');
  mia = await work.person('mia', null);
  await rights(max, h.clients, 'owner');
  await rights(mia, h.clients, 'owner');
  secret = await h.field(work.base, work.tasks, { name: 'Margin', type: 'number', options: { precision: 0 } });
  for (const who of ['max', 'mia']) await work.signIn(who);
  await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 1, [secret]: 40 });
});
const input = (more: object = {}) => ({ sourceTableId: h.work.tasks, fields: [{ fieldId: h.work.name }], ...more });
const make = (who: string, more: object = {}) => h.work.send(who, 'POST', h.syncsOf(h.clients), input(more));
const count = () => Number(h.work.db.prepare('SELECT count(*) AS count FROM syncs').get()?.['count']);

describe('who can make a sync', () => {
  beforeEach(async () => { await rights(max, h.work.base, 'owner'); await rights(max, h.clients, 'owner'); await h.work.signIn('max'); });

  it('nobody who cannot open the source, with the same answer as for a table that does not exist', async () => {
    const before = count();
    const [closed, unknown] = [await make('mia'), await make('mia', { sourceTableId: newId('table') })];
    expect(closed.body).toEqual(unknown.body);
    expect(closed.status).toBe(404);
    expect(count()).toBe(before);
  });
  it('nobody who only edits the source, or only edits the base of the copy', async () => {
    await rights(max, h.work.base, 'editor');
    await h.work.signIn('max');
    await refused(make('max'), 'notAllowed', /manage access to the source table/);
    await rights(max, h.work.base, 'owner');
    await rights(max, h.clients, 'editor');
    await h.work.signIn('max');
    await refused(make('max'), 'notAllowed');
  });
  it('the offer says beforehand what is missing, and does not name a hidden field', async () => {
    const offer = async (who: string): Promise<SyncOffer> => (await h.work.must(who, 'GET', `${h.tableOf(h.work.base, h.work.tasks)}/syncOffer?into=${h.clients}`));
    expect((await offer('max')).missing).toEqual([]);
    await rights(max, h.work.base, 'editor');
    await h.work.signIn('max');
    await fieldRule(secret, 'hidden');
    const less = await offer('max');
    expect(less.missing).toContain('sourceAccess');
    expect(less.fields.map(({ fieldId }) => fieldId)).not.toContain(secret);
    await refused(make('max', { fields: [{ fieldId: h.work.name }, { fieldId: secret }] }), 'notAllowed');
  });
});

describe('the keeper', () => {
  let copy: Copy;
  beforeAll(async () => {
    await rights(max, h.work.base, 'owner');
    await rights(max, h.clients, 'owner');
    await h.work.signIn('max');
    copy = await h.sync([h.work.name, h.work.hours], { who: 'max', back: [h.work.name] });
  });
  const titles = () => h.column(h.clients, copy.tableId, copy.of(h.work.name));

  it('is not named to people who cannot know them, and nor is the source', async () => {
    const view = await h.view(copy.id, h.clients, 'mia');
    expect(view).toMatchObject({ direction: 'in', source: null, copy: { baseId: h.clients }, isMine: false });
    expect(view.fields.map((field) => field.sourceFieldId)).toEqual([null, null]);
    expect(view.missing).toContain('sourceAccess');
    const table = (await h.work.must('mia', 'GET', `/bases/${h.clients}`)).tables.find((one: { id: string }) => one.id === copy.tableId);
    expect(table.sync.from).toBeNull();
    expect(JSON.stringify([view, table, await h.log(copy.id, h.clients, 'mia')])).not.toMatch(new RegExp(`${h.work.base}|${h.work.tasks}|${h.work.name}`));
  });
  it('stops the sync by losing a right: nothing more comes, nothing is deleted, and those in charge are told', async () => {
    await rights(max, h.work.base, 'editor');
    await h.work.signIn('max');
    await h.work.add(h.work.tasks, { [h.work.name]: 'After' });
    await h.settled();
    expect(await titles()).toEqual(['Poster']);
    expect(await h.view(copy.id)).toMatchObject({ state: 'paused', reason: 'keeper', source: { baseId: h.work.base } });
    for (const who of ['ada', 'mia']) expect((await h.work.must(who, 'GET', '/me/inbox')).syncs).toMatchObject([{ kind: 'paused', reason: 'keeper', baseId: h.clients, unread: true }]);
    expect((await h.log(copy.id))[0]).toMatchObject({ kind: 'paused', reason: 'keeper', by: null });
  });
  it('can only be replaced by somebody who has every right', async () => {
    await refused(h.work.send('mia', 'POST', at(copy, '/takeOver')), 'notAllowed');
    await refused(h.work.send('mia', 'POST', at(copy, '/resume')), 'notAllowed');
    await h.work.must('ada', 'POST', at(copy, '/takeOver'));
    await h.settled();
    expect(await titles()).toEqual(['Poster', 'After']);
    expect(await h.view(copy.id)).toMatchObject({ state: 'on', isMine: true });
    expect((await h.work.must('mia', 'GET', '/me/inbox')).syncs).toEqual([]);
  });
  it('is asked in every round, also about a field that is hidden from them since', async () => {
    const own = await h.sync([h.work.name, secret], { who: 'ada' });
    expect(await h.column(h.clients, own.tableId, own.of(secret))).toEqual([40, null]);
    await rights(max, h.work.base, 'owner');
    await h.work.signIn('max');
    await h.work.must('max', 'POST', at(own, '/takeOver'));
    await h.settled();
    // Owners are bound by no rule, so it takes a smaller role for the rule to count.
    await rights(max, h.work.base, 'editor');
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(await h.view(own.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
  });
  it('who was removed takes the sync with them until somebody takes it over', async () => {
    await rights(max, h.work.base, 'owner');
    await h.work.signIn('max');
    const own = await h.sync([h.work.name], { who: 'max' });
    h.work.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(max);
    await h.work.add(h.work.tasks, { [h.work.name]: 'Later' });
    await h.settled();
    expect(await h.view(own.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(await h.column(h.clients, own.tableId, own.of(h.work.name))).not.toContain('Later');
  });
});

describe('the people of the copy', () => {
  it('see neither name nor ID of the source in the history, and a stranger is "somebody"', async () => {
    const copy = await h.sync([h.work.name], { back: [h.work.name] });
    const { id } = (await h.rows(h.clients, copy.tableId))[0]!;
    await h.work.change((await h.rows(h.work.base, h.work.tasks))[0]!.id, { [h.work.name]: 'Poster 2' });
    await h.settled();
    const history = JSON.stringify(await h.work.must('mia', 'GET', `${h.tableOf(h.clients, copy.tableId)}/records/${id}/history`));
    expect(history).toContain('Poster 2');
    expect(history).toContain('"sync"');
    expect(history).not.toMatch(new RegExp(`${h.work.base}|${h.work.tasks}|${h.work.name}|Work`));
  });
  it('change the source only in what the sync allows, with the rights of the keeper', async () => {
    const copy = await h.sync([h.work.name, h.work.hours], { back: [h.work.name] });
    const { id } = (await h.rows(h.clients, copy.tableId))[0]!;
    await h.change(h.clients, copy.tableId, id, { [copy.of(h.work.name)]: 'By Mia' }, 'mia');
    await h.settled();
    expect((await h.rows(h.work.base, h.work.tasks))[0]!.fields[h.work.name]).toBe('By Mia');
    // In the source she is nobody, so its history doesn't name her.
    const cause = JSON.parse(String(h.work.db.prepare('SELECT cause FROM events WHERE table_id = ? ORDER BY seq DESC LIMIT 1').get(h.work.tasks)?.['cause']));
    expect(cause).toMatchObject({ via: 'sync', userId: null });
    await refused(h.work.send('mia', 'POST', `${h.tableOf(h.clients, copy.tableId)}/records`, { records: [{ fields: {} }] }), 'notAllowed');
    await refused(h.work.send('mia', 'POST', `${h.tableOf(h.clients, copy.tableId)}/records/delete`, { ids: [id] }), 'notAllowed');
  });
  it('are told nothing by somebody who does not manage access there', async () => {
    await rights(mia, h.clients, 'editor');
    await h.work.signIn('mia');
    await refused(h.work.send('mia', 'GET', h.syncsOf(h.clients)), 'notAllowed');
  });
});
