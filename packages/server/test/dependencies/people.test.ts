import { beforeAll, describe, expect, it } from 'vitest';
import type { FieldDependencies, Id } from '@sharetable/shared';
import { create, from, script } from '../automations/running.ts';
import { TASKS, workshop } from '../extensions/workshop.ts';
import type { Workshop } from '../extensions/workshop.ts';
import { list, source, when } from '../pages/studio.ts';
import { asked, form, grid, lines, question } from './asked.ts';

type FieldId = Id<'field'>;
let w: Workshop;
let ask: ReturnType<typeof asked>;
let effort: FieldId;
const SAID = 'Something that you can’t see uses this, or may use it.';
const view = async (who: string, config: object, name: string, more: object = {}): Promise<string> => (await w.must(who, 'POST', `${w.inBase}/tables/${w.tasks}/views`, { name, config, ...more })).id;
const seenBy = async (who: string, id: string = effort): Promise<[string[], boolean]> => { const { usedBy } = await ask(id, who); return [lines(usedBy), usedBy.hidden]; };
const warned = async (who: string, id: string = effort): Promise<string[]> => (await w.must(who, 'GET', `${w.inBase}/uses?id=${id}`)).warnings;

/** One field that everything uses. Vera reads, Ed edits, Carl builds tables, Bea also automations; Tom has one table, Guest one interface. */
beforeAll(async () => {
  w = await workshop();
  ask = asked(w.must, w.base);
  await w.person('vera', 'viewer'); await w.person('ed', 'editor'); await w.person('carl', 'creator'); await w.person('bea', 'creator');
  await w.must('ada', 'PUT', `${w.inBase}/permissions`, { principal: { type: 'user', id: w.people.get('bea') }, scope: { level: 'base', id: w.base }, permission: 'automation.edit' });
  await w.signIn('bea');
  await w.person('tom', null); await w.role('tom', 'table', w.tasks, 'creator');
  effort = await w.field(w.tasks, 'Effort', 'number', { precision: 0 });
  await w.field(w.tasks, 'Twice', 'formula', { formula: '{Effort} * 2' });
  const link = await w.link(w.log, w.tasks, 'Task');
  await w.field(w.log, 'Its effort', 'lookup', { linkFieldId: link, targetFieldId: effort, filter: null });
  const sorted = grid({ sort: [{ fieldId: effort, direction: 'asc' }] });
  await view('ada', sorted, 'For all');
  await view('ada', sorted, 'Adas own', { personal: true });
  await view('ed', sorted, 'Eds own', { personal: true });
  await w.page(list(source(w.tasks, [effort, w.name])), 'Published');
  await w.draft(list(source(w.tasks, [effort])), 'ada', 'Unready');
  await w.automation({ type: 'recordUpdated', tableId: w.tasks, viewId: null, fieldIds: [effort] }, [create(w.log, { [w.entry]: from('trigger', 'cells', effort) })], 'Greeting');
  await w.recordRule('guest', w.tasks, when(effort, 'gt', 1));
  await w.place(w.use(await w.extension(), [{ key: 'tasks', fields: { title: [w.name] }, source: source(w.tasks, [w.name, { fieldId: effort, shown: false }], { filter: when(effort, 'gt', 1) }) }]), 'Wall');
});

const OPEN = ['field Twice: formula', 'field Its effort: target', 'view For all: sort'];
const PAGES = ['page Published: both: shown', 'page Unready: draft: shown'];
const AUTOMATION = 'automation Greeting: both: trigger trigger, 1 value';
describe('who sees what', () => {
  it('a reader gets what they could open, and nobody tells them that there is more', async () => {
    // Of a page what readers have. That there is a draft, too, they don't learn.
    expect(await seenBy('vera')).toEqual([[...OPEN, 'page Published: published: shown', 'extension Wall: condition'], false]);
  });
  it('an editor has their own personal view in the list, and not those of others', async () => {
    expect(await seenBy('ed')).toEqual([[...OPEN, 'view Eds own: sort', 'page Published: published: shown', 'extension Wall: condition'], false]);
  });
  it('who may change fields also hears that there is something else, without what, whose or how many', async () => {
    const [found, hidden] = await seenBy('carl');
    expect(found).toEqual([...OPEN, ...PAGES, 'extension Wall: condition']);
    expect(hidden).toBe(true);
    const text = JSON.stringify(await ask(effort, 'carl'));
    for (const secret of ['Greeting', 'Adas own', 'Eds own', 'automation', '"rule"', 'guest']) expect(text).not.toContain(secret);
    expect(await warned('carl')).toEqual(expect.arrayContaining([SAID]));
    expect((await warned('carl')).join()).not.toMatch(/Greeting|automation|access rule|own/);
  });
  it('who builds automations gets them, and the owner everything but the personal views of others', async () => {
    expect((await seenBy('bea'))[0]).toContain(AUTOMATION);
    expect((await seenBy('bea'))[0].join()).not.toContain('rule');
    expect(await seenBy('ada')).toEqual([[...OPEN, 'view Adas own: sort', ...PAGES, AUTOMATION, 'extension Wall: condition', 'rule user guest: records'], true]);
  });
  it('who has only this table learns nothing of the others', async () => {
    const [found, hidden] = await seenBy('tom');
    expect([found, hidden]).toEqual([['field Twice: formula', 'view For all: sort'], true]);
    expect(JSON.stringify(await ask(effort, 'tom'))).not.toContain('Log');
    expect(await warned('tom')).toEqual([expect.stringMatching(/^The field “Twice” uses this/), expect.stringMatching(/^The view “For all” uses this/), SAID]);
  });
  it('with an interface only there is no such list, and a hidden, a missing and a foreign field answer the same', async () => {
    const answers = [];
    await w.fieldRule('ed', effort, 'hidden');
    await w.signIn('ed');
    const { baseId } = await w.elsewhere();
    for (const [who, base, id] of [['guest', w.base, effort], ['ed', w.base, effort], ['ed', w.base, 'fldAAAAAAAAAAAAAA'], ['ada', baseId, effort], ['guest', w.base, 'fldAAAAAAAAAAAAAA']]) {
      const { status, body } = await w.send(who!, 'GET', `/bases/${base}/fields/${id}/dependencies`);
      answers.push([status, body]);
    }
    expect(new Set(answers.map((one) => JSON.stringify(one))).size).toBe(1);
    expect(answers[0]?.[0]).toBe(404);
    // A field that is made of the hidden one says nothing about it to them: they may not change fields.
    const twice = (await ask(effort)).usedBy.groups.flatMap((group) => (group.kind === 'field' ? group.items : []))[0]?.id ?? '';
    expect(await ask(twice, 'ed')).toMatchObject({ uses: { count: 0, groups: [], hidden: false } });
    await w.fieldRule('carl', effort, 'hidden');
    await w.signIn('carl');
    expect(await ask(twice, 'carl')).toMatchObject({ uses: { count: 0, groups: [], hidden: true } });
  });
});

describe('what only some of a thing is told of', () => {
  it('a question of a form that is asked on a condition about a field they cannot see', async () => {
    await w.person('ina', 'creator');
    const [first, second] = [await w.field(w.tasks, 'Secret', 'number', { precision: 0 }), await w.field(w.tasks, 'Known', 'number', { precision: 0 })];
    await view('ada', form(question(first), question(second), question(w.notes, { showIf: { match: 'any', items: [...when(first, 'gt', 1).items, ...when(second, 'gt', 1).items] } })), 'Order');
    expect(await seenBy('ina', second)).toEqual([['view Order: question, questionCondition'], false]);
    await w.fieldRule('ina', first, 'hidden');
    await w.signIn('ina');
    expect(await seenBy('ina', second)).toEqual([['view Order: question'], true]);
  });
  it('that links open a form, only to people who get the list of links', async () => {
    const field = await w.field(w.tasks, 'Linked', 'number', { precision: 0 });
    const id = await view('ada', form(question(field)), 'Fair');
    await w.must('ada', 'POST', `${w.inBase}/forms/${id}/links`, { name: 'Stand' });
    expect(await seenBy('ada', field)).toEqual([['view Fair: question, openLink'], false]);
    expect(await seenBy('ina', field)).toEqual([['view Fair: question'], true]);
    expect(await seenBy('vera', field)).toEqual([['view Fair: question'], false]);
  });
  it('the same for a form on a page, whose links are told apart from what the page asks', async () => {
    const field = await w.field(w.tasks, 'Linked page', 'number', { precision: 0 });
    const id = await w.page({ ...form(question(field)), tableId: w.tasks }, 'Booth');
    await w.must('ada', 'POST', `${w.inBase}/forms/${id}/links`, { name: 'Stand' });
    expect(await seenBy('ada', field)).toEqual([['page Booth: both: question, openLink'], false]);
    expect(await seenBy('ina', field)).toEqual([['page Booth: both: question'], true]);
  });
  it('that an extension decides by a field which records can be chosen, only to people who may set it up', async () => {
    const [entry, rank] = [await w.link(w.tasks, w.log, 'Entry'), await w.field(w.log, 'Rank', 'number', { precision: 0 })];
    const chosen = { fieldId: entry, editable: true, linkChoices: when(rank, 'gt', 1) };
    const needs = { tables: [{ ...TASKS, fields: [...TASKS.fields, { key: 'entry', label: 'Entry', types: ['link'] }] }] };
    await w.place(w.use(await w.extension(needs, 'Chooser'), [{ key: 'tasks', fields: { title: [w.name], entry: [entry] }, source: source(w.tasks, [w.name, chosen]) }]), 'Choice');
    expect(await seenBy('ada', rank)).toEqual([['extension Choice: condition'], false]);
    expect(await seenBy('carl', rank)).toEqual([['extension Choice: condition'], false]);
    expect(await seenBy('ed', rank)).toEqual([[], false]);
  });
  it('a form on a page says to a reader what it asks, and not that it writes more', async () => {
    const [asks, writes] = [await w.field(w.tasks, 'Asked', 'number', { precision: 0 }), await w.field(w.tasks, 'Written', 'number', { precision: 0 })];
    await w.role('vera', 'interface', w.portal, 'editor');
    await w.page({ ...form(question(asks), question(writes, { asked: false, defaultValue: 1 })), tableId: w.tasks }, 'Ask');
    expect((await seenBy('vera', asks))[0]).toEqual(['page Ask: published: question']);
    expect((await seenBy('vera', writes))[0]).toEqual([]);
    expect((await seenBy('ada', writes))[0]).toEqual(['page Ask: both: filledIn']);
  });
  it('a guess about a script is told like the script itself', async () => {
    const field = await w.field(w.tasks, 'Quoted', 'number', { precision: 0 });
    await w.automation({ type: 'recordCreated', tableId: w.tasks }, [script("record.getCellValue('Quoted')")], 'Reader');
    const mayUse = async (who: string): Promise<FieldDependencies['mayUse']> => (await ask(field, who)).mayUse;
    expect(await mayUse('bea')).toMatchObject({ count: 1, hidden: false });
    expect(await mayUse('carl')).toEqual({ count: 0, groups: [], hidden: true });
    expect(await mayUse('vera')).toEqual({ count: 0, groups: [], hidden: false });
  });
});
