import type { Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { clockRounds } from '../../src/app/jobs.ts';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { House } from './house.ts';

const DAY = 86_400_000;
let h: House;
beforeAll(async () => { h = await house(); });
const inbox = async (who = 'ada') => (await h.work.must(who, 'GET', '/me/inbox')).syncs as { id: string; kind: string; count: number; unread: boolean }[];
const unread = async () => (await h.work.must('ada', 'GET', '/me/inbox/count')).unread as number;

describe('what the time changes', () => {
  it('is noticed for a day in the conditions, where not one record changes', async () => {
    const { work } = h;
    const { id, fields: [title, day] } = await h.table(work.base, 'Days', [{ name: 'Title', type: 'text', options: {} }, { name: 'Day', type: 'date', options: { format: 'iso' } }]);
    const now = new Date(work.clock.ms);
    for (const [name, offset] of [['First', 0], ['Second', 1]] as const) await h.add(work.base, id, { [title!]: name, [day!]: new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10) });
    const copy = await h.sync([title!], { from: id, conditions: { match: 'all', items: [{ fieldId: day, operator: 'is', value: { mode: 'today', timeZone: 'UTC' } }] } });
    expect(await h.column(h.clients, copy.tableId, copy.of(title!))).toEqual(['First']);
    work.clock.ms += DAY;
    work.running.parts.syncs.tick();
    await h.settled();
    await work.signIn('ada');
    expect(await h.column(h.clients, copy.tableId, copy.of(title!))).toEqual(['Second']);
    work.clock.ms -= DAY;
    await work.signIn('ada');
  });
  it('goes along although nobody edited a record: conditions about a day, and a formula with today', async () => {
    const { work } = h;
    const due = await h.field(work.base, work.tasks, { name: 'Due', type: 'date', options: { format: 'iso' } });
    const isPast = await h.field(work.base, work.tasks, { name: 'Days left', type: 'formula', options: { formula: "DATETIME_DIFF({Due}, TODAY(), 'days')" } });
    for (const [title, day] of [['Today', '2026-12-14'], ['Tomorrow', '2026-12-15']]) await work.add(work.tasks, { [work.name]: title, [due]: day });
    const some = await h.sync([work.name], { conditions: { match: 'all', items: [{ fieldId: due, operator: 'is', value: { mode: 'today', timeZone: 'UTC' } }] } });
    const all = await h.sync([work.name, isPast]);
    expect(await h.column(h.clients, some.tableId, some.of(work.name))).toEqual(['Today']);
    expect(await h.column(h.clients, all.tableId, all.of(isPast))).toEqual([0, 1]);
    const { accounts, store, syncs } = work.running.parts;
    const round = clockRounds({ accounts, store, syncs }, (_what, error) => { throw error; });
    await round();
    work.clock.ms += DAY;
    await round();
    await h.settled();
    await work.signIn('ada');
    expect(await h.column(h.clients, some.tableId, some.of(work.name))).toEqual(['Tomorrow']);
    expect(await h.column(h.clients, all.tableId, all.of(isPast))).toEqual([-1, 0]);
  });
});

describe('what a person is told', () => {
  it('that a record left the copy: once, counted up, until it is read', async () => {
    const { work, clients } = h;
    const copy = await h.sync([work.name, work.notes], { back: [work.name, work.notes], mayCreate: true, conditions: { match: 'all', items: [{ fieldId: work.notes, operator: 'isNotEmpty' }] } });
    const title = copy.of(work.name);
    const before = await unread();
    for (const name of ['A', 'B']) { await h.add(clients, copy.tableId, { [title]: name }); await h.settled(); }
    const [news] = await inbox();
    expect(news).toMatchObject({ kind: 'left', count: 2, unread: true });
    expect(await unread()).toBe(before + 1);
    expect(await h.rows(clients, copy.tableId)).toEqual([]);
    expect(await h.column(work.base, work.tasks, work.name)).toEqual(expect.arrayContaining(['A', 'B']));
    await work.must('ada', 'POST', '/me/inbox/read', { syncs: [news!.id] });
    expect(await unread()).toBe(before);
    await h.add(clients, copy.tableId, { [title]: 'C' });
    await h.settled();
    expect(await inbox()).toMatchObject([{ kind: 'left', count: 1, unread: true }]);
  });
});

describe('the trash of a copy', () => {
  it('gives a record back only where the sync lets people delete, and then the source has it again too', async () => {
    const { work, clients } = h;
    const [strict, open] = [await h.sync([work.name]), await h.sync([work.name], { mayDelete: true })];
    const source = (await h.rows(work.base, work.tasks))[0]!;
    const copyIn = (copy: { id: string }) => String(work.db.prepare('SELECT copy_id FROM sync_pairs WHERE sync_id = ? AND source_id = ?').get(copy.id, source.id)?.['copy_id']);
    const restore = (id: string) => work.send('ada', 'POST', `/bases/${clients}/trash/restore`, { ids: [id] });
    const isIn = async (base: string, tableId: string, id: string) => (await h.rows(base, tableId)).some((row) => row.id === id);
    await h.trash(work.base, work.tasks, [source.id]);
    await h.settled();
    expect([await isIn(clients, strict.tableId, copyIn(strict)), await isIn(clients, open.tableId, copyIn(open))]).toEqual([false, false]);
    await refused(restore(copyIn(strict)), 'notAllowed');
    await h.settled();
    expect(await isIn(work.base, work.tasks, source.id)).toBe(false);
    expect((await restore(copyIn(open))).status).toBe(200);
    await h.settled();
    expect(await isIn(work.base, work.tasks, source.id)).toBe(true);
    expect([await isIn(clients, strict.tableId, copyIn(strict)), await isIn(clients, open.tableId, copyIn(open))]).toEqual([true, true]);
  });
});

describe('syncs whose tables link each other', () => {
  it('have one keeper, so taking over one takes over all of them', async () => {
    const { work, clients } = h;
    const people = await h.table(work.base, 'People', [{ name: 'Person', type: 'text', options: {} }]);
    const owner = await h.field(work.base, work.tasks, { name: 'Owner', type: 'link', options: { tableId: people.id } });
    const first = await h.sync([work.name, owner]);
    const second = await h.sync([people.fields[0]!], { from: people.id });
    const alone = await h.sync([work.name]);
    const max: Id<'user'> = await work.person('max', 'owner');
    await h.grant(max, clients, 'owner');
    await work.signIn('max');
    await refused(work.send('max', 'PATCH', `${h.syncsOf(clients)}/doesNotExist`, {}), 'notFound');
    await work.must('max', 'POST', `${h.syncsOf(clients)}/${first.id}/takeOver`);
    const keeper = (id: string) => work.db.prepare('SELECT keeper_id FROM syncs WHERE id = ?').get(id)?.['keeper_id'];
    expect([keeper(first.id), keeper(second.id)]).toEqual([max, max]);
    expect(keeper(alone.id)).not.toBe(max);
  });
  it('are taken over from any place in a longer chain, and their links go on', async () => {
    const { work, clients } = h;
    const name = [{ name: 'Name', type: 'text', options: {} }];
    const tables = [await h.table(work.base, 'Cities', name), await h.table(work.base, 'Offices', name), await h.table(work.base, 'Rooms', name)] as const;
    const [cities, offices, rooms] = tables;
    const leads = async (from: { id: Id<'table'> }, to: { id: Id<'table'> }) => h.field(work.base, from.id, { name: 'In', type: 'link', options: { tableId: to.id, withReverse: false, single: true } });
    const [inCity, inOffice] = [await leads(offices, cities), await leads(rooms, offices)];
    const bonn = await h.add(work.base, cities.id, { [cities.fields[0]!]: 'Bonn' });
    const main = await h.add(work.base, offices.id, { [offices.fields[0]!]: 'Main', [inCity]: [bonn] });
    const copies = [await h.sync(cities.fields, { from: cities.id }), await h.sync([offices.fields[0]!, inCity], { from: offices.id }), await h.sync([rooms.fields[0]!, inOffice], { from: rooms.id })] as const;
    const eve: Id<'user'> = await work.person('eve', 'owner');
    await h.grant(eve, clients, 'owner');
    await work.signIn('eve');
    await work.must('eve', 'POST', `${h.syncsOf(clients)}/${copies[2].id}/takeOver`);
    expect(copies.map(({ id }) => work.db.prepare('SELECT keeper_id FROM syncs WHERE id = ?').get(id)?.['keeper_id'])).toEqual([eve, eve, eve]);
    await h.add(work.base, rooms.id, { [rooms.fields[0]!]: 'Blue', [inOffice]: [main] });
    await h.settled();
    expect(await h.column(clients, copies[2].tableId, copies[2].of(inOffice))).toEqual([[expect.objectContaining({ name: 'Main' })]]);
    expect(await h.column(clients, copies[1].tableId, copies[1].of(inCity))).toEqual([[expect.objectContaining({ name: 'Bonn' })]]);
  });
});
