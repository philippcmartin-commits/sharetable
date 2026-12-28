import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

type RecordId = Id<'record'>;
let o: Studio;
let link: Id<'field'>;
let [open, other, closed]: RecordId[] = [];
let task: RecordId;
let EVERY: ReturnType<typeof when>;
/** Guest may change what the page lets them. Entries that begin with "Closed" are not offered. */
beforeEach(async () => {
  o = await studio();
  link = await o.link(o.tasks, o.log, 'Entries');
  [open, other, closed] = [await o.add(o.log, { [o.entry]: 'Open door' }), await o.add(o.log, { [o.entry]: 'The open one' }), await o.add(o.log, { [o.entry]: 'Closed' })];
  EVERY = when(o.entry, 'isNotEmpty');
  task = await o.add(o.tasks, { [o.name]: 'a', [link]: [closed] });
  await o.role('guest', 'interface', o.portal, 'editor');
});
const page = (linkChoices: object | null, more: object = {}) => o.page(list(source(o.tasks, [o.name, { fieldId: link, editable: true, linkChoices: linkChoices as never }], more)));
const choices = (id: string, body: object = {}, who = 'guest', query = '') => o.send(who, 'POST', `${o.at(id)}/choices${query}`, { fieldId: link, ...body });
const names = async (id: string, search = '') => { const { body } = await choices(id, { search }); return body.choices.map((one: { name: string }) => one.name); };
const save = (id: string, ids: (RecordId | undefined)[], who = 'guest') => o.send(who, 'PATCH', `${o.records(o.tasks)}?page=${id}`, { records: [{ id: task, fields: { [link]: ids } }] });
const linked = async () => (await o.column(o.tasks, link) as ({ id: string }[] | null)[])[0]?.map((one) => one.id);

describe('records to choose from on a page', () => {
  it('are those that its builder chose, by name', async () => {
    const id = await page(when(o.entry, 'isNot', 'Closed'));
    expect(await names(id)).toEqual(['Open door', 'The open one']);
    expect(await names(id, 'OPEN')).toEqual(['Open door', 'The open one']);
    expect(await names(id, 'the')).toEqual(['The open one']);
    expect(await names(id, 'closed')).toEqual([]);
    expect(await names(await page(null))).toEqual([]);
  });
  it('says when there are more', async () => {
    await o.must('ada', 'POST', o.records(o.log), { records: Array.from({ length: 20 }, (_, at) => ({ fields: { [o.entry]: `Number ${at}` } })) });
    const { body } = await choices(await page(EVERY), { search: 'number' });
    expect([body.choices.length, body.more]).toEqual([20, false]);
    expect((await choices(await page(EVERY))).body.more).toBe(true);
  });
  it('a rule for the reader takes records and names away', async () => {
    const id = await page(EVERY);
    await o.recordRule('guest', o.log, when(o.entry, 'isNot', 'Open door'));
    expect(await names(id)).toEqual(['Closed', 'The open one']);
    await o.fieldRule('guest', o.entry, 'hidden');
    expect(await names(id)).toEqual([]);
  });
  it('only for a link field that can be changed on this place of this page', async () => {
    const id = await page(EVERY);
    const reading = await o.page(list(source(o.tasks, [{ fieldId: link, linkChoices: EVERY }])));
    const board = await o.page(dashboard({ kind: 'text', text: 'x' }, { kind: 'list', source: source(o.tasks, [{ fieldId: link, editable: true, linkChoices: EVERY }]), layout: { as: 'gallery', coverFieldId: null } }));
    await refused(choices(reading), 'notAllowed');
    await refused(choices(id, { fieldId: o.name }), 'notAllowed');
    await refused(choices(id, { fieldId: o.notes }), 'notFound');
    await refused(choices(id, { fieldId: o.entry }), 'notFound');
    expect((await choices(board, { item: 1 })).body.choices).toHaveLength(3);
    for (const item of [undefined, 0, 2]) await refused(choices(board, { item }), 'notFound');
    await o.role('guest', 'interface', o.portal, 'viewer');
    await refused(choices(id), 'notAllowed');
  });
  it('in a draft only for builders, and nothing by a condition they could not read', async () => {
    const { id } = await o.draft(list(source(o.tasks, [{ fieldId: link, editable: true, linkChoices: when(o.entry, 'isNot', 'Closed') }])));
    await refused(choices(id, {}, 'guest', '?draft=1'), 'notFound');
    await refused(choices(id), 'notFound');
    await o.person('bo', 'creator');
    const seen = async () => (await choices(id, {}, 'bo', '?draft=1')).body.choices.length;
    expect(await seen()).toBe(2);
    const secret = await o.field(o.log, 'Secret', 'text');
    await o.save(id, list(source(o.tasks, [{ fieldId: link, editable: true, linkChoices: when(secret, 'isEmpty') }])));
    expect(await seen()).toBe(3);
    await o.fieldRule('bo', secret, 'hidden');
    expect(await seen()).toBe(0);
  });
});

describe('saving a link on a page', () => {
  it('takes only what is offered; what is there already can stay or go', async () => {
    const id = await page(when(o.entry, 'isNot', 'Closed'));
    expect((await save(id, [closed, open])).status).toBe(200);
    expect(await linked()).toEqual([closed, open]);
    expect((await save(id, [open])).status).toBe(200);
    const [refusedOne, never] = [await save(id, [open, closed]), await save(id, [open, 'recAAAAAAAAAAAAAA'])];
    expect(refusedOne.code).toBe('notFound');
    expect({ ...refusedOne.body.error, requestId: '' }).toEqual({ ...never.body.error, requestId: '' });
    expect(await linked()).toEqual([open]);
    // In the base there is no such limit.
    expect((await o.send('ada', 'PATCH', o.records(o.tasks), { records: [{ id: task, fields: { [link]: [closed] } }] })).status).toBe(200);
  });
  it('takes nothing where no records are offered, also for whoever has the base', async () => {
    const id = await page(null);
    for (const who of ['guest', 'ada']) await refused(save(id, [closed, other], who), 'notFound');
    expect((await save(id, [])).status).toBe(200);
    expect(await linked()).toBeUndefined();
  });
  it('counts for new records and for every place of a dashboard', async () => {
    const id = await page(when(o.entry, 'isNot', 'Closed'), { allowCreate: true });
    const make = (ids: unknown[]) => o.send('guest', 'POST', `${o.records(o.tasks)}?page=${id}`, { records: [{ fields: { [link]: ids } }] });
    await refused(make([closed]), 'notFound');
    expect((await make([open])).status).toBe(200);
    const item = (linkChoices: unknown) => ({ kind: 'list', source: source(o.tasks, [{ fieldId: link, editable: true, linkChoices: linkChoices as never }]), layout: { as: 'gallery', coverFieldId: null } });
    const board = await o.page(dashboard(item(when(o.entry, 'isNot', 'Closed')), item(when(o.entry, 'isNot', 'Open door')), item(null)));
    const at = (place: string, ids: unknown[]) => o.send('guest', 'PATCH', `${o.records(o.tasks)}?page=${board}${place}`, { records: [{ id: task, fields: { [link]: ids } }] });
    await o.change(task, { [link]: [] });
    expect((await at('&item=0', [open])).status).toBe(200);
    await o.change(task, { [link]: [] });
    await refused(at('&item=1', [open]), 'notFound');
    await refused(at('&item=2', [other]), 'notFound');
    await refused(at('', [other]), 'notFound');
  });
});
