import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '@toastable/shared';
import { refused } from '../automationApi/office.ts';
import { list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

/** Buttons that change a record, when something else has changed since the page was published. */
let o: Studio;
let house: Id<'record'>;
beforeEach(async () => {
  o = await studio();
  await o.person('kim', null);
  await o.role('kim', 'interface', o.portal, 'editor');
  house = await o.add(o.tasks, { [o.name]: 'House', [o.notes]: 'old' });
});
const DAY = { format: 'iso', hour12: false, timeZone: 'UTC' };
const press = (page: string, { button = 'b', who = 'kim' } = {}) => o.send(who, 'POST', `${o.at(page)}/buttons/${button}/${house}`);
const cell = async (field: string) => (await o.must('ada', 'GET', `${o.records(o.tasks)}/${house}`)).fields[field] ?? null;
const config = (field: Id<'field'>, to: unknown, more: object = {}) =>
  list(source(o.tasks, [o.name, { fieldId: field, shown: false }]), { buttons: [{ id: 'b', label: 'B', set: [{ fieldId: field, to }], ...more }] });
const converts = async (field: string, type: string, options: object = {}, more: object = {}) => {
  await o.must('ada', 'PATCH', `${o.inBase}/tables/${o.tasks}/fields/${field}`, { field: { type, options }, acceptLoss: true, ...more });
};
const buttonsOf = async (page: string, who = 'kim') => ((await o.read(page, who)).config as unknown as { buttons: { id: string }[] }).buttons.map(({ id }) => id);

describe('a field that has become another kind since', () => {
  const became: [string, string, object][] = [['now', 'text', {}], ['now', 'number', { precision: 0 }], ['now', 'rating', { max: 5 }], ['maker', 'text', {}], ['maker', 'number', { precision: 0 }], ['maker', 'date', { format: 'iso' }]];
  it.each(became)('%s is not written into a %s', async (is, type, options) => {
    const field = await o.field(o.tasks, 'Was', is === 'now' ? 'dateTime' : 'singleUser', is === 'now' ? DAY : {});
    const page = await o.page(config(field, { is }));
    expect(await buttonsOf(page)).toEqual(['b']);
    await converts(field, type, options);
    await refused(press(page), 'conflict', 'do not fit any more');
    expect([await cell(field), await buttonsOf(page), (await o.readDraft(page)).problems.length]).toEqual([null, [], 1]);
  });
  it('the ID of an option never becomes a text', async () => {
    const tables = (await o.must('ada', 'GET', o.inBase)).tables as { fields: { id: string; options: { options: { id: string }[] } }[] }[];
    const option = tables.flatMap(({ fields }) => fields).find(({ id }) => id === o.status)?.options.options[1]?.id;
    const page = await o.page(config(o.status, { is: 'value', value: option }));
    await converts(o.status, 'text');
    await refused(press(page), 'conflict', 'do not fit any more');
    expect(await cell(o.status)).toBeNull();
  });
  it('"empty" takes no links away', async () => {
    await o.add(o.log, { [o.entry]: 'First' });
    const field = await o.field(o.tasks, 'Goes with', 'text');
    await o.change(house, { [field]: 'First' });
    const page = await o.page(config(field, null));
    await converts(field, 'link', { tableId: o.log, single: false }, { open: [o.log] });
    const before = await cell(field);
    expect(before).toHaveLength(1);
    await refused(press(page), 'conflict', 'do not fit any more');
    expect(await cell(field)).toEqual(before);
  });
});

describe('a person that a button writes', () => {
  it('is written by somebody who knows only the interface, and is told to the builder once the account is gone', async () => {
    const by = await o.field(o.tasks, 'By', 'singleUser');
    await o.person('bo', 'editor');
    const page = await o.page(config(by, { is: 'value', value: o.people.get('bo') }));
    expect((await press(page)).status).toBe(200);
    expect((await cell(by)).id).toBe(o.people.get('bo'));
    o.db.prepare("UPDATE users SET status = 'removed' WHERE id = ?").run(o.people.get('bo') ?? '');
    expect([(await o.readDraft(page)).problems.length, await buttonsOf(page)]).toEqual([1, []]);
    await refused(press(page), 'conflict', 'do not fit any more');
  });
  it('is published only by somebody who may know them', async () => {
    const by = await o.field(o.tasks, 'By', 'singleUser');
    await o.person('cy', null);
    await o.role('cy', 'base', o.base, 'creator');
    await o.person('dee', null);
    const made = await o.draft(config(by, { is: 'value', value: o.people.get('dee') }));
    await refused(o.publish(made, 'cy'), 'notAllowed', 'a person that you cannot see');
    expect((await o.publish(made)).status).toBe(200);
  });
});

describe('what changes while the table is being loaded', () => {
  /** Clicks, and does something else before the table is there. */
  const during = async (page: string, work: () => unknown) => {
    const { memory } = o.running.parts.store;
    const real = memory.ready.bind(memory);
    const held = Promise.withResolvers<undefined>();
    const reached = Promise.withResolvers<undefined>();
    const spy = vi.spyOn(memory, 'ready').mockImplementationOnce(async (id) => { reached.resolve(undefined); await held.promise; await real(id); });
    const answer = press(page);
    await reached.promise;
    spy.mockRestore();
    await work();
    held.resolve(undefined);
    return answer;
  };
  it('a role that was taken away counts', async () => {
    const page = await o.page(config(o.notes, { is: 'value', value: 'closed' }));
    const { status } = await during(page, () => o.db.prepare('DELETE FROM role_grants WHERE principal_id = ?').run(o.people.get('kim') ?? ''));
    expect([status, await cell(o.notes)]).toEqual([404, 'old']);
  });
  it('and so does the page as it was published last', async () => {
    const page = await o.page(config(o.notes, { is: 'value', value: 'closed' }));
    const next = async () => { await o.save(page, config(o.notes, { is: 'value', value: 'later' })); expect((await o.publish(await o.readDraft(page))).status).toBe(200); };
    expect([(await during(page, next)).status, await cell(o.notes)]).toEqual([200, 'later']);
  });
});

describe('what a reader learns from a record', () => {
  const record = (page: string, who: string) => o.must(who, 'GET', `${o.records(o.tasks)}/${house}?page=${page}`);
  it('nothing about the condition of a button that they don\'t get', async () => {
    const page = await o.page(config(o.notes, { is: 'value', value: 'closed' }, { showIf: when(o.notes, 'is', 'new') }));
    expect((await record(page, 'kim')).hides).toEqual(['fld~b']);
    expect(await record(page, 'guest')).not.toHaveProperty('hides');
  });
  it('and hears the same for each record when they press it by its ID', async () => {
    const answers = [];
    for (const showIf of [when(o.notes, 'is', 'new'), when(o.notes, 'is', 'old')]) {
      const { status, body } = await press(await o.page(config(o.notes, { is: 'value', value: 'closed' }, { showIf })), { who: 'guest' });
      answers.push([status, body]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]?.[0]).toBe(403);
  });
  it('no address of a button that isn\'t there for it', async () => {
    const address = { formula: '"https://example.com/" & {Notes}', timeZone: 'UTC' };
    const buttons = [{ id: 'look', label: 'Look', address, showIf: when(o.notes, 'is', 'new') }];
    const page = await o.page(list(source(o.tasks, [o.name, { fieldId: o.notes, shown: false }]), { buttons }));
    expect(JSON.stringify(await record(page, 'kim'))).not.toContain('example.com');
    await o.change(house, { [o.notes]: 'new' });
    expect((await record(page, 'kim')).buttons).toEqual({ look: 'https://example.com/new' });
  });
});
