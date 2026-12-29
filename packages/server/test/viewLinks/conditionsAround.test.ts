import { beforeAll, expect, it, vi } from 'vitest';
import type { FilterGroup } from '@toastable/shared';
import { dashboard, list, source, when } from '../pages/studio.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';

/* Ways around what a link shows, found by somebody who hadn't built it: through a lookup, the other side of a link, the first field, and a button. */
let s: Helpers;
beforeAll(async () => { s = await helpers(); await s.person('dora', 'creator'); }, 90_000);
const every = (): FilterGroup => ({ match: 'any', items: [{ fieldId: s.name, operator: 'isEmpty' }, { fieldId: s.name, operator: 'isNotEmpty' }] });
const only = (fieldId: string, showIf: FilterGroup, more: object = {}) => ({ fieldId, showIf, editable: true, ...more }) as never;
const patch = (who: string, field: string, body: object, table: string = s.tasks) => s.send(who, 'PATCH', `${s.inBase}/tables/${table}/fields/${field}`, body);

it('a field that becomes a button shows nothing behind a lookup, neither its address nor what was there', async () => {
  const city = await s.field(s.clients, 'City', 'text');
  await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.clients}/records`, { records: [{ id: s.harbour, fields: { [city]: 'Kiel' } }] });
  const [shown, all] = [await s.field(s.tasks, 'City of', 'lookup', { linkFieldId: s.owner, targetFieldId: city, filter: null }), await s.field(s.tasks, 'Cities', 'rollup', { linkFieldId: s.owner, targetFieldId: city, filter: null, formula: 'ARRAYJOIN(values)' })];
  const page = await s.page(list(source(s.tasks, [s.name, shown])), 'City');
  const { secret } = await s.linkTo([page]);
  expect((await s.record(secret, s.roof, { pageId: page })).text).toContain('Kiel');
  const options = { label: 'Go', color: 'blue', automationId: null, address: { formula: `"https://x.example/" & {${s.budget}}` } };
  expect((await patch('dora', city, { acceptLoss: true, field: { type: 'button', options } }, s.clients)).status).toBe(200);
  for (const { text } of [await s.record(secret, s.roof, { pageId: page }), await s.records(secret, { search: 'x.example' }, { pageId: page })]) expect(text).not.toMatch(/x\.example|7770777|Kiel/);
  // People with a role get no more by it.
  const cells = await s.cells(s.roof);
  expect([cells[shown] ?? [], cells[all] ?? '']).toEqual([[], '']);
}, 60_000);
it('a hidden link field is written from its other side neither by adding nor by taking away', async () => {
  const kind = await s.field(s.tasks, 'Kind', 'text');
  const blocks = await s.field(s.tasks, 'Blocks', 'link', { tableId: s.tasks });
  const other = String(s.db.prepare("SELECT json_extract(options, '$.reverseFieldId') AS id FROM fields WHERE id = ?").get(blocks)?.['id']);
  await s.change(s.roof, { [kind]: 'open' });
  await s.change(s.door, { [kind]: 'shut' });
  const page = await s.page(list(source(s.tasks, [s.written(s.name), s.written(kind), s.written(blocks, { linkChoices: every() }), only(other, when(kind, 'is', 'open'), { linkChoices: every() })], { allowCreate: true })), 'Blocks');
  const { secret } = await s.linkTo([page], { mayChange: true, mayDelete: false });
  const at = { pageId: page };
  expect((await s.write(secret, s.door, { [other]: [s.roof] }, at)).status).toBe(404);
  expect((await s.write(secret, s.roof, { [blocks]: [s.door] }, at)).code).toBe('notFound');
  expect((await s.create(secret, { [s.name]: 'New', [blocks]: [s.door] }, at)).code).toBe('notFound');
  expect((await s.choices(secret, 'doo', { ...at, fieldId: blocks })).body.choices).toEqual([]);
  expect((await s.cells(s.door))[other] ?? []).toEqual([]);
  await s.change(s.roof, { [blocks]: [s.door] });
  expect((await s.write(secret, s.roof, { [blocks]: [] }, at)).code).toBe('notAllowed');
  expect((await s.write(secret, s.roof, { [s.name]: 'Roof', [blocks]: [s.door] }, at)).status).toBe(200);
  // Where it is shown, both ways are open.
  await s.change(s.door, { [kind]: 'open' });
  expect((await s.write(secret, s.roof, { [blocks]: [] }, at)).status).toBe(200);
  expect((await s.write(secret, s.roof, { [blocks]: [s.door] }, at)).status).toBe(200);
}, 60_000);
it('a hidden value comes neither through a lookup in the same table nor, for the first field, by looking for a name', async () => {
  const [kind, extra, next] = [await s.field(s.tasks, 'Sort', 'text'), await s.field(s.tasks, 'Extra', 'text'), await s.field(s.tasks, 'Next', 'link', { tableId: s.tasks })];
  await s.change(s.door, { [kind]: 'shut', [extra]: 'zebra' });
  await s.change(s.roof, { [kind]: 'open', [next]: [s.door] });
  const extraOf = await s.field(s.tasks, 'Extra of next', 'lookup', { linkFieldId: next, targetFieldId: extra, filter: null });
  const showIf = when(kind, 'is', 'open');
  const page = await s.page(list(source(s.tasks, [only(s.name, showIf), kind, only(extra, showIf), s.written(next, { linkChoices: every() }), extraOf])), 'Named');
  const { secret } = await s.linkTo([page], { mayChange: true, mayDelete: false });
  for (const id of [s.door, s.roof]) expect((await s.record(secret, id, { pageId: page })).text).not.toMatch(/zebra|Door/);
  expect((await s.records(secret, { search: 'zebra' }, { pageId: page })).text).not.toContain(s.roof);
  expect((await s.choices(secret, 'doo', { pageId: page, fieldId: next })).body.choices).toEqual([]);
}, 60_000);
it('no time zone is taken that can be calculated with but not written', async () => {
  const at = await s.field(s.tasks, 'At', 'dateTime', { format: 'local', hour12: false, timeZone: 'Europe/Berlin' });
  for (const timeZone of ['2020-01-01T00:00Z', 'T00[UTC]', 'IST', '']) expect([timeZone, (await patch('dora', at, { field: { type: 'dateTime', options: { format: 'local', hour12: false, timeZone } } })).status]).toEqual([timeZone, 400]);
  expect((await s.send('ada', 'PATCH', s.inBase, { timeZone: 'T00[UTC]' })).status).toBe(400);
});
it('a number isn’t given out that was worked out while the link was closed', async () => {
  const page = await s.page(dashboard({ kind: 'number', source: source(s.tasks, [s.hours]), measure: { how: 'count', fieldId: null } }), 'Numbers');
  const link = await s.linkTo([page]);
  const { store } = s.running.parts;
  const real = store.look.bind(store);
  vi.spyOn(store, 'look').mockImplementationOnce(((...args: Parameters<typeof store.look>) => { s.db.prepare('UPDATE view_links SET is_on = 0 WHERE id = ?').run(link.id); return real(...args); }) as typeof store.look);
  expect((await s.post('/view/item', { secret: link.secret, pageId: page, item: 0, asked: { filter: null } })).status).toBe(404);
});
