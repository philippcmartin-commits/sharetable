import { FRAME_LIMITS, framePicture, PICTURE_LIMITS } from '@sharetable/shared';
import type { FramePicture } from '@sharetable/shared';
import { expect, test } from 'vitest';
import type { AppSide } from '../../src/host/given.ts';
import { REC, now, play } from './stage.ts';

type HostNews = Parameters<Parameters<AppSide['watch']>[2]>[0];
const id = (name: string): string => `att${name.padEnd(14, '0')}`;
const file = (name: string, more: object = {}): never => ({ id: id(name), filename: `${name}.png`, type: 'image/png', size: 10, url: `/files/${name}?page=secret`, ...more }) as never;
const query = { filter: null, sort: [], search: '', limit: 2 };
const watch = { kind: 'watch', list: 1, table: 'tasks', query };
const ask = (name: string, more: object = {}): object => ({ kind: 'picture', ask: 1, table: 'tasks', record: REC, field: 'columns/0', file: id(name), ...more });
const other = (letter: string): string => `rec${letter.repeat(14)}`;
const drawn = (): FramePicture => ({ bytes: new Uint8Array([1, 2, 3]).buffer, type: 'image/webp', width: 64, height: 32 });

/** A frame with one list open. `tell` changes what is in it. */
async function withList(app: Partial<AppSide> = {}) {
  let news: (news: HostNews) => void = () => {};
  const asked: string[] = [];
  const stage = await play({
    watch: (_table, _query, tell) => { news = tell; return () => {}; },
    picture: async (table, { record, fieldId, file: one }) => { asked.push([table, record, fieldId, one.url].join(' ')); return drawn(); }, ...app,
  });
  await stage.say(watch);
  const tell = async (...records: { id: string; fields: object }[]): Promise<void> => { news({ records: records as never, hasMore: false, total: records.length }); await stage.settle(); };
  await tell({ id: REC, fields: { fldTitle: 'A', fldOne: [file('own'), file('second')], fldTwo: [{ linkedRecordId: other('Z'), value: [file('deep')] }], fldSalary: [file('unchosen')], fldName: [file('staff')] } });
  return { stage, tell, news: (one: HostNews) => { news(one); }, asked, last: () => stage.heard.at(-1), [Symbol.dispose]() { stage[Symbol.dispose](); } };
}

test('a file of an open list is drawn by the app, and the frame gets the picture without an address', async () => {
  using w = await withList();
  await w.stage.say(ask('own'), ask('deep', { ask: 2, field: 'columns/1' }));
  expect(w.asked).toEqual([`tasks ${REC} fldOne /files/own?page=secret`, `tasks ${REC} fldTwo /files/deep?page=secret`]);
  const got = w.stage.heard.filter((one) => one.kind === 'picture');
  expect(got.map(({ ask: number, picture }) => [number, picture?.type, picture?.width, picture?.height, [...new Uint8Array(picture?.bytes ?? new ArrayBuffer(0))]])).toEqual([[1, 'image/webp', 64, 32, [1, 2, 3]], [2, 'image/webp', 64, 32, [1, 2, 3]]]);
  expect(JSON.stringify(w.stage.heard.slice(1)), 'no address, no ID of a field, no file of another field').not.toMatch(/secret|fldOne|unchosen|staff0/);
});
test.each([
  ['of another record', ask('own', { record: other('B') })], ['that it made up', ask('nobody')], ['of a field that was not chosen for this key', ask('unchosen')], ['by another field of the record', ask('own', { field: 'title' })],
  ['of a field that nobody has chosen', ask('own', { field: 'due' })], ['of a field that every object has', ask('own', { field: 'constructor' })], ['of another table', ask('own', { table: 'people' })], ['of a list of another table', ask('staff', { table: 'people', field: 'name' })], ['of a table that does not exist', ask('own', { table: 'other' })],
])('refuses a file %s, and nothing is asked of the app', async (_what, message) => {
  using w = await withList();
  await w.stage.say(message, { ...message, kind: 'openFile', ask: undefined });
  expect(w.last()).toMatchObject({ kind: 'refused', ask: 1 });
  expect([w.asked, w.stage.named('openFile'), w.stage.named('ended')]).toEqual([[], [], []]);
});
test('a record that has left the list takes its files along, also those that are just being drawn', async () => {
  let finish = (): void => {};
  using w = await withList({ picture: () => new Promise((resolve) => { finish = () => { resolve(drawn()); }; }) });
  await w.stage.say(ask('own'));
  await w.tell({ id: other('B'), fields: { fldOne: [] } });
  finish();
  await w.stage.settle();
  expect(w.last()).toMatchObject({ kind: 'refused', ask: 1, text: 'There is no such file here' });
  await w.stage.say(ask('own', { ask: 2 }));
  expect(w.last()).toMatchObject({ kind: 'refused', ask: 2 });
});
test('a file that was taken out, a closed list, a list in trouble and a field that was taken away give nothing', async () => {
  using w = await withList();
  const refused = async (number: number): Promise<void> => { await w.stage.say(ask('own', { ask: number })); expect(w.last(), String(number)).toMatchObject({ kind: 'refused', ask: number }); };
  const full = { id: REC, fields: { fldOne: [file('own')] } };
  await w.tell({ id: REC, fields: { fldOne: [file('second')] } });
  await refused(1);
  await w.tell(full);
  w.news({ trouble: 'Not now' });
  await refused(2);
  await w.tell(full);
  w.stage.opened.update({ ...now, tables: { tasks: { ...now.tables['tasks'] as (typeof now.tables)[string], fields: {} } } });
  await refused(3);
  w.stage.opened.update(now);
  await w.stage.say(ask('own', { ask: 4 }));
  expect(w.last()).toMatchObject({ kind: 'picture', ask: 4 });
  await w.stage.say({ kind: 'leave', list: 1 });
  await refused(5);
});
test('a record beyond the limit of the list was never told, so its files are not there either', async () => {
  using w = await withList();
  await w.tell(...['B', 'C', 'D'].map((letter) => ({ id: other(letter), fields: { fldOne: [file(letter)] } })));
  await w.stage.say(ask('C', { record: other('C') }), ask('D', { record: other('D'), ask: 2 }));
  expect(w.stage.heard.slice(-2).map((one) => [one.kind, 'ask' in one && one.ask]).sort()).toEqual([['picture', 1], ['refused', 2]]);
});
test('opening one hands the app the file and the others of its cell, and counts like opening a record', async () => {
  using w = await withList();
  const open = { ...ask('second'), kind: 'openFile', ask: undefined };
  await w.stage.say(open);
  expect(w.stage.named('openFile')).toMatchObject([['openFile', 'tasks', { record: REC, fieldId: 'fldOne', file: { id: id('second') }, all: [{ id: id('own') }, { id: id('second') }] }]]);
  await w.stage.say(open, open, { kind: 'open', table: 'tasks', record: REC }, open, open);
  expect(w.stage.named('ended')).toEqual([['ended', 'tooMuch']]);
  expect(w.stage.named('openFile')).toHaveLength(4);
});
test('too many at once, or a number twice, end the frame', async () => {
  const never = { picture: () => new Promise<null>(() => {}) };
  using many = await withList(never);
  await many.stage.say(...Array.from({ length: FRAME_LIMITS.pictures }, (_, at) => ask('own', { ask: at })));
  expect(many.stage.named('ended')).toEqual([]);
  await many.stage.say(ask('own', { ask: 999 }));
  expect(many.stage.named('ended')).toEqual([['ended', 'tooMuch']]);
  using twice = await withList(never);
  await twice.stage.say(ask('own'), ask('own'));
  expect(twice.stage.named('ended')).toEqual([['ended', 'tooMuch']]);
});
test.each([['an address', { file: '/api/v1/bases' }], ['an ID of a record', { file: REC }], ['a way out of its ID', { file: `${id('own')}/../x` }], ['no file', { file: undefined }], ['something more', { size: 9999 }]])('%s instead of a file is none of our messages', async (_what, more) => {
  using w = await withList();
  await w.stage.say(ask('own', more));
  expect(w.stage.named('ended')).toEqual([['ended', 'unknownMessage']]);
});
test('the kit lets in only a small picture of a kind that can not hold code, whatever the app draws', async () => {
  const wrong: Partial<Record<keyof FramePicture, unknown>>[] = [{ type: 'image/svg+xml' }, { type: 'text/html' }, { width: PICTURE_LIMITS.side + 1 }, { height: 0 }, { width: 1.5 }, { bytes: new ArrayBuffer(PICTURE_LIMITS.bytes + 1) }, { bytes: new ArrayBuffer(0) }, { bytes: '<svg/>' }];
  for (const more of wrong) expect(framePicture({ ...drawn(), ...more } as FramePicture), JSON.stringify(more)).toBeNull();
  expect(Object.keys(framePicture({ ...drawn(), url: '/secret' } as never) ?? {})).toEqual(['bytes', 'type', 'width', 'height']);
  using w = await withList({ picture: async () => ({ ...drawn(), type: 'image/svg+xml' }) as never });
  await w.stage.say(ask('own'));
  expect(w.last()).toEqual({ kind: 'picture', ask: 1, picture: null });
});
