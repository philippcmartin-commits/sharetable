import { beforeAll, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let copy: Copy;
let name: string;
let hours: string;
let status: string;
let open: string;
let done: string;
beforeAll(async () => {
  h = await house();
  const { work } = h;
  const options = JSON.parse(String(work.db.prepare('SELECT options FROM fields WHERE id = ?').get(work.status)?.['options'])).options as { id: string }[];
  [open, done] = [options[0]!.id, options[1]!.id];
  for (const [title, hour] of [['Poster', 2], ['Flyer', 5]]) await work.add(work.tasks, { [work.name]: title, [work.hours]: hour, [work.status]: open });
  copy = await h.sync([work.name, work.hours, work.status], {
    back: [work.name, work.status], conditions: { match: 'all', items: [{ fieldId: work.status, operator: 'is', value: open }] }, mayCreate: true, mayDelete: true,
  });
  [name, hours, status] = [copy.of(work.name), copy.of(work.hours), copy.of(work.status)];
});
const here = () => h.rows(h.clients, copy.tableId);
const there = () => h.rows(h.work.base, h.work.tasks);
const rowOf = async (title: string) => (await here()).find((row) => row.fields[name] === title)!;
const sourceOf = async (title: string) => (await there()).find((row) => row.fields[h.work.name] === title)!;

describe('a copy that changes its source', () => {
  it('takes a change of the copy to the source, and says who made it and that a sync brought it', async () => {
    await h.change(h.clients, copy.tableId, (await rowOf('Poster')).id, { [name]: 'Poster A2' });
    await h.settled();
    const source = await sourceOf('Poster A2');
    expect(source.fields[h.work.hours]).toBe(2);
    const cause = JSON.parse(String(h.work.db.prepare('SELECT cause FROM events WHERE record_id = ? ORDER BY seq DESC LIMIT 1').get(source.id)?.['cause']));
    expect(cause).toMatchObject({ via: 'sync', sync: { syncId: copy.id }, userId: expect.stringMatching(/^usr/) });
  });
  it('does not send its own change back', async () => {
    await h.settled();
    const before = [h.events(h.work.tasks), h.events(copy.tableId)];
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect([h.events(h.work.tasks), h.events(copy.tableId)]).toEqual(before);
    await h.change(h.clients, copy.tableId, (await rowOf('Flyer')).id, { [name]: 'Flyer A5' });
    await h.settled();
    expect([h.events(h.work.tasks), h.events(copy.tableId)]).toEqual([before[0]! + 1, before[1]! + 1]);
  });
  it('refuses a field that does not go back, from the Owner too', async () => {
    const { id } = await rowOf('Poster A2');
    await refused(h.work.send('ada', 'PATCH', `${h.tableOf(h.clients, copy.tableId)}/records`, { records: [{ id, fields: { [hours]: 9 } }] }), 'notAllowed');
    const described = (await h.work.must('ada', 'GET', `/bases/${h.clients}`)).tables.find((table: { id: string }) => table.id === copy.tableId);
    expect(described.fields.find((field: { id: string }) => field.id === hours).access).toBe('readOnly');
    expect(described.sync).toMatchObject({ id: copy.id, state: 'on', from: { baseName: 'Work', tableName: 'Tasks' }, mayCreate: true });
  });
  it('makes a new record in the source, and one that does not match stays there only', async () => {
    const id = await h.add(h.clients, copy.tableId, { [name]: 'Sticker', [status]: open });
    await h.settled();
    expect((await sourceOf('Sticker')).fields[h.work.status]).toMatchObject({ id: open });
    const made = await h.add(h.clients, copy.tableId, { [name]: 'Banner', [status]: done });
    await h.settled();
    expect(await sourceOf('Banner')).toBeDefined();
    expect((await here()).map((row) => row.id)).toContain(id);
    expect((await here()).map((row) => row.id)).not.toContain(made);
    const { syncs } = await h.work.must('ada', 'GET', '/me/inbox');
    expect(syncs).toMatchObject([{ kind: 'left', syncId: copy.id, tableId: copy.tableId, count: 1, unread: true }]);
    expect((await h.log(copy.id)).map(({ kind }) => kind)).toContain('left');
  });
  it('brings a record back with the own fields of the copy once it matches again', async () => {
    const own = await h.field(h.clients, copy.tableId, { name: 'Remark', type: 'text', options: {} });
    const { id } = await rowOf('Sticker');
    await h.change(h.clients, copy.tableId, id, { [own]: 'Ours' });
    await h.settled();
    const source = await sourceOf('Sticker');
    await h.work.change(source.id, { [h.work.status]: done });
    await h.settled();
    expect(await rowOf('Sticker')).toBeUndefined();
    await h.work.change(source.id, { [h.work.status]: open, [h.work.name]: 'Sticker 2' });
    await h.settled();
    expect(await rowOf('Sticker 2')).toMatchObject({ id, fields: { [own]: 'Ours' } });
  });
  it('deletes and brings back on both sides', async () => {
    const { id } = await rowOf('Sticker 2');
    const source = await sourceOf('Sticker 2');
    await h.trash(h.clients, copy.tableId, [id]);
    await h.settled();
    expect(await sourceOf('Sticker 2')).toBeUndefined();
    await h.work.must('ada', 'POST', `/bases/${h.clients}/trash/restore`, { id });
    await h.settled();
    expect((await sourceOf('Sticker 2')).id).toBe(source.id);
    await h.trash(h.work.base, h.work.tasks, [source.id]);
    await h.settled();
    expect(await rowOf('Sticker 2')).toBeUndefined();
  });
  it('lets the source win when both sides changed, and says so in the log without a value', async () => {
    const [mine, theirs] = [await rowOf('Poster A2'), await sourceOf('Poster A2')];
    await Promise.all([h.work.change(theirs.id, { [h.work.name]: 'From the source' }), h.change(h.clients, copy.tableId, mine.id, { [name]: 'From the copy' })]);
    // Whichever came first may have been carried over already, so this one is made certain by a pause.
    await h.settled();
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    await h.work.must('ada', 'POST', `${at}/pause`);
    await h.work.change(theirs.id, { [h.work.name]: 'Source wins' });
    await h.change(h.clients, copy.tableId, mine.id, { [name]: 'Copy loses' });
    await h.settled();
    expect((await rowOf('Copy loses')).id).toBe(mine.id);
    await h.work.must('ada', 'POST', `${at}/resume`);
    await h.settled();
    expect((await rowOf('Source wins')).id).toBe(mine.id);
    const entry = (await h.log(copy.id)).find(({ kind }) => kind === 'conflict');
    expect(entry).toMatchObject({ record: { id: mine.id }, field: { id: name } });
    const history = await h.work.must('ada', 'GET', `${h.tableOf(h.clients, copy.tableId)}/records/${mine.id}/history`);
    expect(JSON.stringify(history)).toContain('Copy loses');
  });
});
