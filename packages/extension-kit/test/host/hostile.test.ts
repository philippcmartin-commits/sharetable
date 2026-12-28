import { FRAME_LIMITS } from '@sharetable/shared';
import { expect, test } from 'vitest';
import { REC, play } from './stage.ts';

const query = { filter: null, sort: [], search: '', limit: 100 };
const watch = { kind: 'watch', list: 1, table: 'tasks', query };
const deep = (levels: number): unknown => { let value: unknown = 1; for (let level = 0; level < levels; level += 1) value = [value]; return value; };
const groups = (levels: number): object => { let value: object = { field: 'title', operator: 'isEmpty' }; for (let level = 0; level < levels; level += 1) value = { match: 'all', items: [value] }; return value; };

const unknown: [string, unknown][] = [
  ['an object instead of text', { kind: 'shown' }], ['a list with four billion places', new Array(4_294_967_295)], ['nothing', undefined], ['a number', 1], ['bytes', new Uint8Array(10)], ['no JSON', '{'], ['null', 'null'], ['a list', '[]'],
  ['a kind that does not exist', '{"kind":"readEverything"}'], ['a kind that every object has', '{"kind":"constructor"}'], ['a kind that is no text', '{"kind":{"toString":1}}'], ['one property too many', '{"kind":"shown","more":1}'],
  ['a message of the app', '{"kind":"start","code":"","css":"","now":{}}'], ['another prototype', '{"kind":"shown","__proto__":{"x":1}}'], ['brackets without end', `{"kind":"shown","x":${'['.repeat(400_000)}${']'.repeat(400_000)}}`],
  ...([
    ['an ID of a table', { ...watch, table: 'tblAAAAAAAAAAAAAA/x' }], ['a field by path', { ...watch, query: { ...query, sort: [{ field: 'title/../x', direction: 'asc' }] } }], ['a field called __proto__', { ...watch, query: { ...query, sort: [{ field: '__proto__', direction: 'asc' }] } }],
    ['too many records', { ...watch, query: { ...query, limit: 5001 } }], ['no records', { ...watch, query: { ...query, limit: 0 } }], ['half a record', { ...watch, query: { ...query, limit: 1.5 } }], ['a long search', { ...watch, query: { ...query, search: 'x'.repeat(201) } }],
    ['an unknown operator', { ...watch, query: { ...query, filter: { match: 'all', items: [{ field: 'title', operator: 'matches', value: '(a+)+$' }] } } }], ['groups in groups', { ...watch, query: { ...query, filter: groups(6) } }],
    ['too many conditions', { ...watch, query: { ...query, filter: { match: 'all', items: Array.from({ length: 3 }, () => ({ match: 'any', items: Array.from({ length: 70 }, () => ({ field: 'title', operator: 'isEmpty' })) })) } } }],
    ['a path instead of a record', { kind: 'open', table: 'tasks', record: '../../admin' }], ['a record of another kind', { kind: 'delete', ask: 1, table: 'tasks', ids: ['usrAAAAAAAAAAAAAA'] }], ['nothing to delete', { kind: 'delete', ask: 1, table: 'tasks', ids: [] }],
    ['too many at once', { kind: 'create', ask: 1, table: 'tasks', records: Array.from({ length: 51 }, () => ({ title: 'x' })) }], ['a value nested too deeply', { kind: 'create', ask: 1, table: 'tasks', records: [{ title: deep(20) }] }],
    ['a number that is none', { kind: 'create', ask: -1, table: 'tasks', records: [{ title: 'x' }] }], ['a long error', { kind: 'trouble', text: 'x'.repeat(2001), file: null, line: null }],
  ] as [string, object][]).map(([name, message]): [string, unknown] => [name, JSON.stringify(message)]),
];
test.each(unknown)('ends the frame because of %s', async (_, message) => {
  using stage = await play();
  await stage.raw(message, JSON.stringify({ kind: 'open', table: 'tasks', record: REC }));
  expect(stage.named('ended')).toEqual([['ended', 'unknownMessage']]);
  expect(stage.named('removed')).toHaveLength(1);
  expect(stage.named('open'), 'nothing counts any more').toEqual([]);
});
test('the same messages without the mistake are fine', async () => {
  using stage = await play();
  await stage.say(watch, { ...watch, query: { ...query, filter: groups(5), limit: 5000 } }, { kind: 'open', table: 'tasks', record: REC }, { kind: 'create', ask: 1, table: 'tasks', records: [{ title: deep(5) }] }, { kind: 'trouble', text: 'x', file: null, line: null }, { kind: 'shown' });
  expect(stage.named('ended')).toEqual([]);
  expect(stage.calls.map(([name]) => name).sort()).toEqual(['create', 'open', 'shown', 'stopped', 'trouble', 'watch', 'watch']);
});

test('a flood ends the frame, and the rest of it is not looked at', async () => {
  using stage = await play();
  await stage.raw(...Array.from({ length: 20_000 }, () => '{"kind":"trouble","text":"x","file":null,"line":null}'));
  expect(stage.named('ended')).toEqual([['ended', 'tooMuch']]);
  expect(stage.named('trouble')).toHaveLength(FRAME_LIMITS.troubles);
});
test('large messages end it: one that is too large, or many that are just not', async () => {
  using one = await play();
  await one.raw('x'.repeat(FRAME_LIMITS.message + 1));
  expect(one.named('ended')).toEqual([['ended', 'tooMuch']]);
  using many = await play();
  await many.raw(...Array.from({ length: 12 }, () => JSON.stringify({ kind: 'create', ask: 1, table: 'people', records: [{ name: 'x'.repeat(950_000) }] })));
  expect(many.named('ended')).toEqual([['ended', 'tooMuch']]);
});
test('it can not cover the screen with records', async () => {
  using stage = await play();
  await stage.raw(...Array.from({ length: 6 }, () => `{"record":"${REC}","table":"tasks","kind":"open"}`));
  expect([stage.named('open').length, stage.named('ended')]).toEqual([5, [['ended', 'tooMuch']]]);
});
test('too many lists, too many changes at once, or the same number twice', async () => {
  using lists = await play();
  await lists.say(...Array.from({ length: 51 }, (_, list) => ({ ...watch, list })));
  expect([lists.named('watch').length, lists.named('stopped').length, lists.named('ended')]).toEqual([50, 50, [['ended', 'tooMuch']]]);
  const never = { create: () => new Promise<string[]>(() => {}) };
  const create = (ask: number): object => ({ kind: 'create', ask, table: 'tasks', records: [{ title: 'x' }] });
  using changes = await play(never);
  await changes.say(...Array.from({ length: 50 }, (_, ask) => create(ask)));
  expect(changes.named('ended')).toEqual([]);
  await changes.say(create(50));
  expect(changes.named('ended')).toEqual([['ended', 'tooMuch']]);
  using twice = await play(never);
  await twice.say(create(1), create(1));
  expect(twice.named('ended')).toEqual([['ended', 'tooMuch']]);
});
test('a frame that leads itself to another page is ended, and gets nothing a second time', async () => {
  using stage = await play();
  const before = stage.heard.length;
  stage.load();
  await stage.settle();
  expect([stage.named('ended'), stage.heard.length]).toEqual([[['ended', 'left']], before]);
});
test('something of ours that fails does not end it, and tells no more than its message', async () => {
  using stage = await play({ watch: () => { throw new TypeError('Not now'); }, create: async () => { throw { secret: 1 }; } });
  await stage.say(watch, { kind: 'create', ask: 1, table: 'tasks', records: [{ title: 'x' }] });
  expect(stage.heard.slice(-2)).toEqual([{ kind: 'noRecords', list: 1, text: 'Not now' }, { kind: 'refused', ask: 1, text: 'This did not work' }]);
});
