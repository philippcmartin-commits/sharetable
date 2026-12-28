import { expect, test } from 'vitest';
import type { AppSide } from '../../src/host/given.ts';
import { REC, field, manifest, now, play } from './stage.ts';

type HostNews = Parameters<Parameters<AppSide['watch']>[2]>[0];
const query = { filter: null, sort: [], search: '', limit: 100 };

test('the element is closed before it is in the page', async () => {
  using stage = await play();
  expect(Object.fromEntries(stage.attributes)).toEqual({ sandbox: 'allow-scripts', allow: '', referrerpolicy: 'no-referrer', title: 'Tasks', src: '/frame' });
});
test('the start names keys, and nothing that was not chosen', async () => {
  using stage = await play();
  const [start] = stage.heard;
  expect(start).toMatchObject({ kind: 'start', code: 'code', css: 'css', now: { settings: { days: 7 }, person: { name: 'Ada' }, theme: 'dark', timeZone: 'Europe/Berlin' } });
  const text = JSON.stringify(start);
  for (const hidden of ['fldTitle"', 'fldOne"', 'not in the manifest']) expect(text.replaceAll(/Name of fld\w+/g, '')).not.toContain(hidden);
  if (start?.kind !== 'start') throw new Error('No start');
  const [tasks, people] = start.now.tables;
  expect(tasks?.fields.map((one) => [one.handle, one.editable])).toEqual([['title', true], ['columns/0', true], ['columns/1', false]]);
  expect(tasks?.may, 'allowed to delete, but the author did not ask for it').toEqual(['create', 'update']);
  expect(people).toMatchObject({ may: [], fields: [{ editable: false }] });
});
test('only known parts of a look and of options get in', async () => {
  const look = { as: 'formula', formula: '{Salary}*2', precision: 2 } as never;
  const tables = { tasks: { name: 'x', may: [], fields: { title: [field('fldTitle', { look, options: [{ id: 'sel1', name: 'A', color: 'red', secret: 'S3' } as never] })] } } };
  using stage = await play({}, { now: { ...now, tables } });
  expect(JSON.stringify(stage.heard)).not.toMatch(/Salary|S3/);
});
test('a list: IDs go out, handles come back, and values of other fields never do', async () => {
  let news: (news: HostNews) => void = () => {};
  using stage = await play({ watch: (...given) => { stage.calls.push(['watch', given[0], given[1]]); [, , news] = given; return () => { stage.calls.push(['stopped']); }; } });
  await stage.say({ kind: 'watch', list: 1, table: 'tasks', query: { ...query, limit: 2, filter: { match: 'any', items: [{ field: 'title', operator: 'is', value: 'x' }, { match: 'all', items: [{ field: 'columns/1', operator: 'isEmpty' }] }] }, sort: [{ field: 'columns/0', direction: 'desc' }] } });
  expect(stage.named('watch')).toEqual([['watch', 'tasks', { limit: 2, search: '', sort: [{ fieldId: 'fldOne', direction: 'desc' }], filter: { match: 'any', items: [{ fieldId: 'fldTitle', operator: 'is', value: 'x' }, { match: 'all', items: [{ fieldId: 'fldTwo', operator: 'isEmpty' }] }] } }]]);
  const file = { id: 'att1', filename: 'a.pdf', type: 'pdf', size: 1, url: '/files/secret' } as never;
  const record = { id: REC, fields: { fldTitle: 'A', fldOne: [file], fldTwo: [{ linkedRecordId: REC, value: [file] }] as never, fldSalary: 5000 } };
  news({ records: [record, record, record], hasMore: true, total: 9 });
  await stage.settle();
  const got = stage.heard.at(-1);
  expect(got).toMatchObject({ kind: 'records', list: 1, hasMore: true, total: 9 });
  if (got?.kind !== 'records') throw new Error('No records');
  expect(got.records).toHaveLength(2);
  expect(Object.keys(got.records[0]?.fields ?? {})).toEqual(['title', 'columns/0', 'columns/1']);
  expect(JSON.stringify(got)).not.toMatch(/5000|fldTitle|secret/);
  await stage.say({ kind: 'leave', list: 1 });
  const before = stage.heard.length;
  news({ records: [], hasMore: false, total: 0 });
  await stage.settle();
  expect([stage.named('stopped').length, stage.heard.length]).toEqual([1, before]);
});
test('changes go out with IDs, and what is not allowed is answered and not done', async () => {
  using stage = await play({ update: async () => { throw new Error('Somebody else changed it'); } });
  await stage.say(
    { kind: 'create', ask: 1, table: 'tasks', records: [{ title: 'New', 'columns/0': null }] }, { kind: 'update', ask: 2, table: 'tasks', records: [{ id: REC, fields: { title: 'x' } }] },
    { kind: 'update', ask: 3, table: 'tasks', records: [{ id: REC, fields: { 'columns/1': 'read only' } }] }, { kind: 'create', ask: 4, table: 'tasks', records: [{ due: '2026-01-01' }] },
    { kind: 'delete', ask: 5, table: 'tasks', ids: [REC] }, { kind: 'update', ask: 6, table: 'people', records: [{ id: REC, fields: { name: 'x' } }] }, { kind: 'create', ask: 7, table: 'constructor', records: [{ title: 'x' }] },
  );
  const answers = new Map(stage.heard.flatMap((one) => ('ask' in one ? [[one.ask, one] as const] : [])));
  expect(answers.get(1)).toEqual({ kind: 'done', ask: 1, ids: [REC] });
  expect(answers.get(2)).toEqual({ kind: 'refused', ask: 2, text: 'Somebody else changed it' });
  for (const refused of [3, 4, 5, 6, 7]) expect(answers.get(refused)?.kind, String(refused)).toBe('refused');
  expect(answers.get(3)).toMatchObject({ text: '"columns/1" can not be changed here' });
  expect(stage.named('create')).toEqual([['create', 'tasks', [{ fldTitle: 'New', fldOne: null }]]]);
  expect([stage.named('remove'), stage.named('ended')]).toEqual([[], []]);
});
test('a field nobody has chosen can not be asked about', async () => {
  using stage = await play();
  await stage.say({ kind: 'watch', list: 1, table: 'tasks', query: { ...query, filter: { match: 'all', items: [{ field: 'due', operator: 'isEmpty' }] } } }, { kind: 'watch', list: 2, table: 'tasks', query: { ...query, sort: [{ field: 'toString', direction: 'asc' }] } });
  expect(stage.heard.filter((one) => one.kind === 'noRecords').map((one) => one.list)).toEqual([1, 2]);
  expect(stage.named('watch')).toEqual([]);
});
test('new rights count from the next message on', async () => {
  using stage = await play();
  stage.opened.update({ ...now, tables: { tasks: { name: 'Projects', may: [], fields: {} } } });
  await stage.say({ kind: 'create', ask: 1, table: 'tasks', records: [{ title: 'x' }] });
  expect(stage.heard.at(-1)).toMatchObject({ kind: 'refused', ask: 1 });
  expect(stage.heard.at(-2)).toMatchObject({ kind: 'now', now: { tables: [{ may: [], fields: [] }, { key: 'people', name: 'People' }] } });
});
test('says when the frame hangs and when it is back', async () => {
  using stage = await play({}, { pulseMs: 15 });
  await new Promise((resolve) => { setTimeout(resolve, 80); });
  expect(stage.named('hangs')).toEqual([['hangs', true]]);
  expect(stage.heard.filter((one) => one.kind === 'alive')).toHaveLength(1);
  await stage.say({ kind: 'alive' });
  expect(stage.named('hangs').slice(0, 2)).toEqual([['hangs', true], ['hangs', false]]);
});
test('the end takes everything along', async () => {
  using stage = await play();
  await stage.say({ kind: 'watch', list: 1, table: 'tasks', query });
  stage.opened.end();
  stage.opened.end();
  await stage.say({ kind: 'open', table: 'tasks', record: REC });
  expect(stage.calls.map(([name]) => name)).toEqual(['watch', 'removed', 'stopped']);
  expect(manifest.name).toBe('Tasks');
});
test('a frame whose page never comes hangs too', async () => {
  using stage = await play({}, { pulseMs: 15 }, false);
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  expect(stage.named('hangs')).toEqual([['hangs', true]]);
  stage.load();
  await stage.settle();
  expect(stage.named('hangs').slice(0, 2)).toEqual([['hangs', true], ['hangs', false]]);
});
