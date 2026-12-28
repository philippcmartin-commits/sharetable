import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** In the copy, somebody makes a firm out of its name in the link of a task. Both tables go both ways. */
let h: House;
let firms: Id<'table'>;
let firm: Id<'field'>;
let city: Id<'field'>;
let link: Id<'field'>;
let copies: { tasks: Copy; firms: Copy };
const names = (cells: unknown[]) => cells.map((cell) => (Array.isArray(cell) ? cell.map((one: { name: string }) => one.name) : cell));
const inSource = async () => ({ links: names(await h.column(h.work.base, h.work.tasks, link)), firms: await h.column(h.work.base, firms, firm) });
const inCopy = async () => ({ links: names(await h.column(h.clients, copies.tasks.tableId, copies.tasks.of(link))), firms: await h.column(h.clients, copies.firms.tableId, copies.firms.of(firm)) });
const turn = (copy: Copy, to: 'pause' | 'resume') => h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/${to}`);
/** As the picker does it: the whole cell, with a name where there is no record yet. */
const pick = async (links: object[]) => {
  const [task] = await h.rows(h.clients, copies.tasks.tableId);
  return h.work.send('ada', 'POST', `${h.tableOf(h.clients, copies.tasks.tableId)}/records/${task!.id}/fields/${copies.tasks.of(link)}/new`, { links });
};
const start = async ({ mayCreate = true, single = false, conditions }: { mayCreate?: boolean; single?: boolean; conditions?: object } = {}) => {
  link = await h.field(h.work.base, h.work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: true, single } });
  await h.work.add(h.work.tasks, { [h.work.name]: 'Poster' });
  const back = (...ids: string[]) => ids.map((fieldId) => ({ fieldId, goesBack: true }));
  const { along: [other], ...made } = await h.work.must('ada', 'POST', h.syncsOf(h.clients), { sourceTableId: h.work.tasks, fields: back(h.work.name, link),
    along: [{ sourceTableId: firms, fields: back(firm), mayCreate, ...(conditions ? { conditions } : {}) }] });
  await h.settled();
  copies = { tasks: h.copyOf(made), firms: h.copyOf(other) };
};

beforeEach(async () => {
  h = await house();
  const made = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }, { name: 'City', type: 'text', options: {} }]);
  [firms, firm, city] = [made.id, made.fields[0]!, made.fields[1]!];
});

describe('a record that is made through a link of the copy', () => {
  it.each([[false], [true]])('is made in the source and linked there, once (one at most: %s)', async (single) => {
    await start({ single });
    expect((await pick([{ name: 'Elm' }])).status).toBe(200);
    await h.settled();
    expect(await inSource()).toEqual({ links: [['Elm']], firms: ['Elm'] });
    expect(await inCopy()).toEqual({ links: [['Elm']], firms: ['Elm'] });
    // The next rounds change nothing any more.
    const before = h.events(h.work.tasks);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(h.events(h.work.tasks)).toBe(before);
  });
  it.each([['firms', 'tasks'], ['tasks', 'firms']] as const)('whichever of the two syncs works later (%s)', async (late, early) => {
    await start();
    await turn(copies[late], 'pause');
    expect((await pick([{ name: 'Elm' }])).status).toBe(200);
    await h.settled();
    // Without its record there is nothing yet that the link could lead to.
    expect(await inSource()).toEqual({ links: [null], firms: early === 'firms' ? ['Elm'] : [] });
    expect(await inCopy()).toEqual({ links: [['Elm']], firms: ['Elm'] });
    await turn(copies[late], 'resume');
    await h.settled();
    expect(await inSource()).toEqual({ links: [['Elm']], firms: ['Elm'] });
    expect(await inCopy()).toEqual({ links: [['Elm']], firms: ['Elm'] });
  });
  it('stays when both rested, and goes together with a record that was there', async () => {
    await start();
    const birch = await h.work.add(firms, { [firm]: 'Birch' });
    await h.settled();
    for (const copy of [copies.tasks, copies.firms]) await turn(copy, 'pause');
    const [there] = await h.rows(h.clients, copies.firms.tableId);
    expect((await pick([{ id: there!.id }, { name: 'Elm' }])).status).toBe(200);
    for (const copy of [copies.tasks, copies.firms]) await turn(copy, 'resume');
    await h.settled();
    expect(await inSource()).toEqual({ links: [['Birch', 'Elm']], firms: ['Birch', 'Elm'] });
    expect((await h.rows(h.work.base, firms))[0]!.id).toBe(birch);
  });
  it('is refused if the sync of its table takes no new records, and nothing is made', async () => {
    await start({ mayCreate: false });
    await refused(pick([{ name: 'Elm' }]), 'notAllowed');
    await h.settled();
    expect(await inSource()).toEqual({ links: [null], firms: [] });
    expect(await inCopy()).toEqual({ links: [null], firms: [] });
  });
  it('is not made in the source if the sync lost that permission while it rested', async () => {
    await start();
    await turn(copies.firms, 'pause');
    expect((await pick([{ name: 'Elm' }])).status).toBe(200);
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${copies.firms.id}`, { mayCreate: false });
    await turn(copies.firms, 'resume');
    await h.settled();
    expect(await inSource()).toEqual({ links: [null], firms: [] });
    // Nobody loses what they wrote: here it stays.
    expect(await inCopy()).toEqual({ links: [['Elm']], firms: ['Elm'] });
  });
  // A known limit: with the record the link leaves too, and nothing is left that could go back.
  it('leaves the copy if it does not match the conditions, and the log says so', async () => {
    await start({ conditions: { match: 'all', items: [{ fieldId: city, operator: 'is', value: 'Bonn' }] } });
    expect((await pick([{ name: 'Elm' }])).status).toBe(200);
    await h.settled();
    expect(await inSource()).toEqual({ links: [null], firms: ['Elm'] });
    expect(await inCopy()).toEqual({ links: [null], firms: [] });
    expect((await h.log(copies.firms.id)).map(({ kind }) => kind)).toContain('left');
  });
});
