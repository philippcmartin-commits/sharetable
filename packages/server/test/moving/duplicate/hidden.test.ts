import type { Id } from '@sharetable/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { studio, when } from '../../pages/studio.ts';
import type { Studio } from '../../pages/studio.ts';
import { copying, during } from './copying.ts';

/*
 * Eve is an editor who doesn't see the notes, nor the records of the board. Whatever is copied, she must not learn from the copy what the original keeps from her.
 */
const [SECRET, BOARD] = ['the salary is 5000', 'Board meeting'];
let s: Studio;
let c: ReturnType<typeof copying>;
let record: Id<'record'>;
beforeEach(async () => {
  s = await studio();
  c = copying(s);
  record = await s.add(s.tasks, { [s.name]: 'Open one', [s.notes]: SECRET });
  await s.add(s.tasks, { [s.name]: BOARD, [s.notes]: SECRET });
  await s.person('eve', 'editor');
  await s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal: { type: 'user', id: s.people.get('eve') }, scope: { level: 'base', id: s.base }, permission: 'export' });
  await s.fieldRule('eve', s.notes, 'hidden');
  await s.recordRule('eve', s.tasks, when(s.name, 'doesNotContain', 'Board'));
  await s.signIn('eve');
}, 30_000);
afterEach(() => { vi.restoreAllMocks(); });

/** One open live connection that looks at these tables, and everything it was told. */
async function live(who: string, tableIds: string[]) {
  const url = s.running.url;
  const socket = new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(`${url.replace(/^http/, 'ws')}/api/v1/live`, { headers: { cookie: s.cookieOf(who), origin: url } });
  const told: string[] = [];
  const waitFor = (type: string) => vi.waitFor(() => { expect(told.some((one) => one.includes(`"type":"${type}"`))).toBe(true); }, { timeout: 5000 });
  socket.onmessage = ({ data }) => { told.push(String(data)); };
  await waitFor('ready');
  const watch = (ids: string[]): void => { socket.send(JSON.stringify({ type: 'watch', baseId: s.base, tables: ids.map((tableId) => ({ tableId, records: [record] })) })); };
  watch(tableIds);
  await waitFor('watching');
  return { told, watch, waitFor, close: () => { socket.close(); } };
}
/** Everything that Eve can ask about a table and one record in it, as text. */
async function everything(tableId: string, recordId: string, fieldId: string, name: string): Promise<string> {
  const inTable = `${s.inBase}/tables/${tableId}`;
  const asked: [string, string, unknown?][] = [
    ['GET', s.inBase], ['GET', `${s.inBase}/openapi.json`], ['GET', `${s.inBase}/trash`], ['GET', '/workspaces'], ['POST', `${inTable}/records/query`, {}], ['POST', `${inTable}/records/query`, { search: 'salary' }],
    ['POST', `${inTable}/records/query`, { search: 'Board' }], ['GET', `${inTable}/records/${recordId}`], ['GET', `${inTable}/records/${recordId}/history`],
  ];
  const texts = await Promise.all(asked.map(async ([method, path, body]) => { const reply = await s.send('eve', method, path, body); expect(reply.status, path).toBe(200); return JSON.stringify(reply.body); }));
  // By its name or its ID the copy is no more there than a field that never was.
  const plain = (reply: { status: number; body: unknown }, ...own: string[]): string => own.reduce((text, one) => text.replaceAll(one, '-'), JSON.stringify([reply.status, reply.body]));
  const ghost = 'fldNONExxxxxxxxxx';
  const both: ((id: string, called: string) => [string, string, unknown])[] = [
    (id) => ['POST', `${inTable}/records/query`, { fields: [id] }], (id) => ['POST', `${inTable}/records/query`, { filter: when(id as Id<'field'>, 'isNotEmpty') }],
    (id) => ['POST', `${inTable}/records/query`, { sort: [{ fieldId: id, direction: 'asc' }] }], (_, called) => ['POST', `${inTable}/formula`, { formula: `{${called}}` }],
    (id) => ['PATCH', `${inTable}/records`, { records: [{ id: recordId, fields: { [id]: 'x' } }] }],
  ];
  for (const ask of both) {
    const [copy, none] = [await s.send('eve', ...ask(fieldId, name)), await s.send('eve', ...ask(ghost, 'Nothing here'))];
    expect(plain(copy, fieldId, name)).toBe(plain(none, ghost, 'Nothing here'));
  }
  const { id } = await s.must('eve', 'POST', `${inTable}/exports`, { viewId: null });
  await vi.waitFor(async () => { expect((await s.must('eve', 'GET', `${inTable}/exports/${id}/state`)).status).toBe('ready'); }, { timeout: 5000 });
  const file = await fetch(`${s.running.url}/api/v1${inTable}/exports/${id}`, { headers: { cookie: s.cookieOf('eve') } });
  expect(file.status).toBe(200);
  return [...texts, await file.text()].join('\n');
}

describe('an editor who does not see a field', () => {
  it('doesn\'t see its copy anywhere either, not while it is made and not afterwards', async () => {
    const screen = await live('eve', [s.tasks]);
    let halfway = '';
    during(async () => { halfway = JSON.stringify(await s.must('ada', 'GET', s.inBase)) + JSON.stringify(await s.must('eve', 'GET', s.inBase)) + JSON.stringify(await s.must('ada', 'GET', `${s.inBase}/trash`)); });
    const id = await c.field(s.tasks, s.notes, { name: 'Pay' });
    expect(halfway).not.toMatch(/Pay|salary/);
    expect(halfway).not.toContain(id);
    expect((await c.seen(s.tasks))[record]?.[id]).toBe(SECRET);
    const known = await everything(s.tasks, record, id, 'Pay');
    await s.change(record, { [id]: `${SECRET}, more or less` });
    await s.change(record, { [s.name]: 'Renamed' });
    await vi.waitFor(() => { expect(screen.told.join()).toContain('Renamed'); }, { timeout: 5000 });
    screen.close();
    for (const text of [known, await everything(s.tasks, record, id, 'Pay'), screen.told.join('\n')]) { expect(text).not.toMatch(/Pay|salary|Board/); expect(text).not.toContain(id); }
    expect(known).toContain('Open one');
  });
  it('doesn\'t see it in the copy of the table, nor the records she doesn\'t see', async () => {
    const screen = await live('eve', [s.tasks]);
    let halfway: string[] = [];
    during(async () => {
      const [arriving] = c.rows('SELECT t.id AS table_id, b.id AS base_id FROM tables t JOIN bases b ON b.id = t.base_id WHERE b.arriving = 1');
      const paths = [`/bases/${arriving?.['base_id']}`, `/bases/${arriving?.['base_id']}/tables/${arriving?.['table_id']}/records/query`, `${s.inBase}/tables/${arriving?.['table_id']}/records/query`];
      halfway = await Promise.all(['ada', 'eve'].flatMap((who) => paths.map(async (path) => String((await s.send(who, path.endsWith('query') ? 'POST' : 'GET', path, path.endsWith('query') ? {} : undefined)).code))));
      const places = JSON.stringify([await s.must('ada', 'GET', '/workspaces'), await s.must('ada', 'GET', '/trash'), await s.must('ada', 'GET', s.inBase)]);
      expect(places).not.toContain('Tasks copy');
    });
    const copy = await c.table(s.tasks);
    expect(halfway).toEqual(Array(6).fill('notFound'));
    const [open, board] = c.records(copy);
    const notes = String(c.fields(copy)['Notes']?.['id']);
    expect((await c.seen(copy))[board?.['id']]?.[notes]).toBe(SECRET);
    screen.watch([s.tasks, copy]);
    await s.change(open?.['id'], { [notes]: `${SECRET}, more or less` }, 'ada', copy);
    await s.change(board?.['id'], { [notes]: `${SECRET}, more or less` }, 'ada', copy);
    const known = await everything(copy, open?.['id'], notes, 'Notes');
    screen.close();
    for (const text of [known, screen.told.join('\n')]) { expect(text).not.toMatch(/salary|Board/); expect(text).not.toContain(notes); expect(text).not.toContain(board?.['id']); }
    expect(known).toContain('Open one');
    expect((await s.send('eve', 'GET', `${s.inBase}/tables/${copy}/records/${board?.['id']}`)).code).toBe('notFound');
  });
});

describe('rights on the table itself', () => {
  it('shut the same people out of the copy, and let the same ones in', async () => {
    await s.person('out', 'editor');
    await s.person('tom', null);
    await s.role('out', 'table', s.tasks, 'none');
    await s.role('tom', 'table', s.tasks, 'viewer');
    const copy = await c.table(s.tasks);
    const seen = async (who: string): Promise<string[]> => (await s.must(who, 'GET', s.inBase)).tables.map(({ name }: { name: string }) => name);
    expect([await seen('out'), await seen('tom')]).toEqual([['Log'], ['Tasks', 'Tasks copy']]);
    expect((await s.send('out', 'POST', `${s.records(copy)}/query`, {})).body.error).toEqual((await s.send('out', 'POST', `${s.records(s.tasks)}/query`, {})).body.error);
    expect((await s.send('tom', 'POST', s.records(copy), { records: [{ fields: {} }] })).code).toBe('notAllowed');
  });
  it('are those of the end, also when a rule came while the copy was made', async () => {
    await s.person('tom', 'editor');
    during(() => s.fieldRule('tom', s.hours, 'hidden'));
    const copy = await c.table(s.tasks);
    const names = (await s.must('tom', 'GET', s.inBase)).tables.find(({ id }: { id: string }) => id === copy).fields.map(({ name }: { name: string }) => name);
    expect(names).toEqual(['Name', 'Notes', 'Status']);
  });
  it('hide the new field on the other side of a link from those who don\'t see the old one', async () => {
    const link = await s.link(s.tasks, s.log, 'Entries');
    const reverse = c.fields(s.tasks)['Entries']?.['options'].reverseFieldId;
    await s.fieldRule('eve', reverse, 'hidden');
    const count = async (): Promise<number> => (await s.must('eve', 'GET', s.inBase)).tables.find(({ id }: { id: string }) => id === s.log).fields.length;
    const before = await count();
    await c.table(s.tasks);
    await c.field(s.tasks, link);
    expect(Object.keys(c.fields(s.log))).toHaveLength(4);
    expect(await count()).toBe(before);
  });
  it('have records of the copy where they named records of the table', async () => {
    const parent = await s.link(s.tasks, s.tasks, 'Parent');
    await s.change(record, { [parent]: [record] });
    await s.person('tom', 'editor');
    await s.recordRule('tom', s.tasks, when(parent, 'hasAnyOf', [record]));
    const mine = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
    for (const who of ['tom', 'ada']) await s.must(who, 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: `Of ${who}`, personal: true, config: mine });
    const copy = await c.table(s.tasks);
    expect(Object.keys(await c.seen(copy, 'tom'))).toEqual([c.records(copy)[0]?.['id']]);
    // The others' personal views stay with the original, also their number.
    expect(c.rows('SELECT name FROM views WHERE table_id = ? AND owner_id IS NOT NULL', copy)).toEqual([{ name: 'Of ada' }]);
  });
});
