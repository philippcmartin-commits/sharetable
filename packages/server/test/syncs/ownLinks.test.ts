import type { Id, TableDescription } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** A copy that only gets data. The people there add links of their own to it, to a table that belongs to their base only. */
let h: House;
let copy: Copy;
let rooms: { id: Id<'table'>; fields: Id<'field'>[] };
let own: Id<'field'>;
let reverse: Id<'field'>;
let before: string;
const names = (cells: unknown[]) => cells.map((cell) => (Array.isArray(cell) ? cell.map((one: { name: string }) => one.name) : cell));
/** Everything that the base of the source is made of. */
const source = () => JSON.stringify(['tables', 'fields', 'records', 'events', 'links'].map((name) => h.work.db.prepare(name === 'tables' ? 'SELECT * FROM tables WHERE base_id = ?1'
  : name === 'links' ? 'SELECT l.* FROM links l JOIN fields f ON f.id = l.link_field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?1' : `SELECT x.* FROM ${name} x JOIN tables t ON t.id = x.table_id WHERE t.base_id = ?1`).all(h.work.base)));
const described = async (table: string): Promise<TableDescription> => (await h.work.must('ada', 'GET', `/bases/${h.clients}`)).tables.find((one: TableDescription) => one.id === table);

beforeAll(async () => {
  h = await house();
  const { work } = h;
  await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 3 });
  await work.add(work.tasks, { [work.name]: 'Flyer', [work.hours]: 4 });
  copy = await h.sync([work.name, work.hours]);
  before = source();
  rooms = await h.table(h.clients, 'Rooms', [{ name: 'Room', type: 'text', options: {} }, { name: 'Seats', type: 'number', options: { precision: 0 } }]);
  own = await h.field(h.clients, copy.tableId, { name: 'Shown in', type: 'link', options: { tableId: rooms.id, withReverse: true } });
  reverse = (await described(rooms.id)).fields.find(({ type }) => type === 'link')!.id;
});

describe('a link that somebody adds to a copy', () => {
  it('can be edited from both ends, although everything else only comes from the source', async () => {
    const hall = await h.add(h.clients, rooms.id, { [rooms.fields[0]!]: 'Hall', [rooms.fields[1]!]: 80 });
    const [poster, flyer] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, poster!.id, { [own]: [hall] });
    expect(names(await h.column(h.clients, rooms.id, reverse))).toEqual([['Poster']]);
    await h.change(h.clients, rooms.id, hall, { [reverse]: [poster!.id, flyer!.id] });
    expect(names(await h.column(h.clients, copy.tableId, own))).toEqual([['Hall'], ['Hall']]);
    expect((await described(copy.tableId)).fields.map(({ access }) => access)).toEqual(['readOnly', 'readOnly', 'editable']);
  });
  it('makes a room out of its name, because that table belongs to this base', async () => {
    const [, flyer] = await h.rows(h.clients, copy.tableId);
    await h.work.must('ada', 'POST', `${h.tableOf(h.clients, copy.tableId)}/records/${flyer!.id}/fields/${own}/new`, { links: [{ name: 'Lobby' }] });
    expect(names(await h.column(h.clients, copy.tableId, own))).toEqual([['Hall'], ['Lobby']]);
  });
  it('carries lookups and rollups in both directions, which follow the source', async () => {
    const seats = await h.field(h.clients, copy.tableId, { name: 'Seats', type: 'lookup', options: { linkFieldId: own, targetFieldId: rooms.fields[1], filter: null } });
    const hours = await h.field(h.clients, rooms.id, { name: 'Hours', type: 'rollup', options: { linkFieldId: reverse, targetFieldId: copy.of(h.work.hours), filter: null, formula: 'SUM(values)', timeZone: 'Europe/Berlin', format: null } });
    expect(await h.column(h.clients, copy.tableId, seats)).toMatchObject([[{ value: 80 }], null]);
    expect(await h.column(h.clients, rooms.id, hours)).toEqual([3, 4]);
    await h.settled();
    expect(source()).toBe(before);
    await h.work.change((await h.rows(h.work.base, h.work.tasks))[0]!.id, { [h.work.hours]: 10 });
    await h.settled();
    expect(await h.column(h.clients, rooms.id, hours)).toEqual([10, 4]);
  });
  it('stays when the records come and go, and nothing of it reaches the source', async () => {
    before = source();
    const [, flyer] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, flyer!.id, { [own]: [] });
    await h.settled();
    expect(source()).toBe(before);
    const [poster] = await h.rows(h.work.base, h.work.tasks);
    await h.trash(h.work.base, h.work.tasks, [poster!.id]);
    await h.settled();
    expect(names(await h.column(h.clients, rooms.id, reverse))).toEqual([null, null]);
    await h.work.must('ada', 'POST', `/bases/${h.work.base}/trash/restore`, { ids: [poster!.id] });
    await h.settled();
    expect(names(await h.column(h.clients, rooms.id, reverse))).toEqual([['Poster'], null]);
  });
});
