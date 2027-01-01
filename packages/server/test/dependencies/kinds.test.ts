import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id, StepConditionGroup } from '@toastable/shared';
import { create, from, say, script, step, update } from '../automations/running.ts';
import { workshop } from '../extensions/workshop.ts';
import type { Workshop } from '../extensions/workshop.ts';
import { dashboard, list, source, when } from '../pages/studio.ts';
import { asked, fieldsIn, form, grid, lines, question } from './asked.ts';

type FieldId = Id<'field'>;
let w: Workshop;
let ask: ReturnType<typeof asked>;
const view = async (config: object, name: string, tableId: string = w.tasks): Promise<string> => (await w.must('ada', 'POST', `${w.inBase}/tables/${tableId}/views`, { name, config })).id;
const usedBy = async (id: string): Promise<string[]> => lines((await ask(id)).usedBy);
beforeAll(async () => { w = await workshop(); ask = asked(w.must, w.base); });
const fresh = (name: string, type = 'number', options: object = { precision: 0 }): Promise<FieldId> => w.field(w.tasks, name, type, options);

describe('used by', () => {
  it('other fields of the same and of another table, each with what it does', async () => {
    const [effort, done] = [await fresh('Effort'), await fresh('Finished', 'checkbox', {})];
    await fresh('Twice', 'formula', { formula: '{Effort} * 2' });
    await fresh('Touched', 'modifiedTime', { withTime: true, watchedFieldIds: [effort] });
    const link = await w.link(w.log, w.tasks, 'Task');
    const about = { linkFieldId: link, filter: { match: 'all', items: [{ fieldId: effort, operator: 'gt', value: 1 }] } };
    await w.field(w.log, 'Its effort', 'lookup', { ...about, targetFieldId: effort });
    await w.field(w.log, 'All effort', 'rollup', { linkFieldId: link, targetFieldId: effort, formula: 'SUM(values)' });
    await w.field(w.log, 'How many', 'count', about);
    const answer = await ask(effort);
    expect(lines(answer.usedBy)).toEqual(['field Twice: formula', 'field Touched: watched', 'field Its effort: target, condition', 'field All effort: target', 'field How many: condition']);
    expect(answer).toMatchObject({ field: { id: effort, name: 'Effort', type: 'number', table: { id: w.tasks, name: 'Tasks' } }, uses: { count: 0, groups: [], hidden: false }, usedBy: { count: 5, hidden: false }, mayUse: { count: 0 } });
    expect(answer.usedBy.groups).toMatchObject([{ kind: 'field', count: 5, hasMore: false }]);
    expect(fieldsIn(answer.usedBy)[2]).toMatchObject({ type: 'lookup', table: { id: w.log, name: 'Log' } });
    // The other side of the link is a field of Tasks, and each is what the other one hangs on.
    const other = fieldsIn((await ask(link)).uses).find(({ roles }) => roles.includes('otherSide'))?.id ?? '';
    expect(lines((await ask(link)).usedBy)).toEqual(['field Log: otherSide', 'field Its effort: link', 'field All effort: link', 'field How many: link']);
    expect(lines((await ask(link)).uses)).toEqual(['field Name: linkedName', 'field Log: otherSide']);
    expect(await usedBy(other)).toEqual(['field Task: otherSide']);
    expect(await usedBy(done)).toEqual([]);
    // The field that names the records of a table, for the table and for whoever links to it.
    expect(await usedBy(w.name)).toEqual(['table Tasks: ', 'field Task: linkedName']);
  });
  it('a button that opens an address, for the fields that its formula reads', async () => {
    const town = await fresh('B town', 'text', {});
    const button = await fresh('B map', 'button', { label: 'Map', color: 'blue', automationId: null, address: { formula: '"https://maps.example/" & {B town}' } });
    expect(await usedBy(town)).toEqual(['field B map: formula']);
    expect(lines((await ask(button)).uses)).toEqual(['field B town: formula']);
  });
  it('views: what they do with it, but not that they show it', async () => {
    const [number, choice, day, files] = [await fresh('V number'), await fresh('V choice', 'singleSelect', { options: [{ id: newId('option'), name: 'A', color: 'blue' }] }), await fresh('V day', 'date', { format: 'iso' }), await fresh('V files', 'attachment', {})];
    await view(grid({ fields: [{ fieldId: number, hidden: false, width: 200 }, { fieldId: choice, hidden: true }] }), 'Merely shown');
    await view(grid({ filter: when(number, 'gt', 1), sort: [{ fieldId: number, direction: 'asc' }], group: [{ fieldId: choice, direction: 'asc' }], color: { by: 'option', fieldId: choice } }), 'Grid');
    await view(grid({ color: { by: 'conditions', rules: [{ filter: when(number, 'gt', 5), color: 'red' }] } }), 'Coloured');
    const board = { filter: null, sort: [], fields: [], color: null };
    await view({ ...board, type: 'kanban', stackFieldId: choice, coverFieldId: files }, 'Board');
    await view({ ...board, type: 'gallery', coverFieldId: files }, 'Gallery');
    await view({ ...board, type: 'calendar', startFieldId: day, endFieldId: null }, 'Calendar');
    await view({ ...board, type: 'timeline', group: [{ fieldId: choice, direction: 'asc' }], startFieldId: day, endFieldId: day }, 'Timeline');
    expect(await usedBy(number)).toEqual(['view Grid: condition, sort', 'view Coloured: color']);
    expect(await usedBy(choice)).toEqual(['view Grid: color, group', 'view Board: stack', 'view Timeline: group']);
    expect(await usedBy(day)).toEqual(['view Calendar: start', 'view Timeline: start, end']);
    expect(await usedBy(files)).toEqual(['view Board: cover', 'view Gallery: cover']);
    expect((await ask(day)).usedBy.groups).toMatchObject([{ items: [{ type: 'calendar', table: { id: w.tasks, name: 'Tasks' }, personal: false }, { type: 'timeline' }] }]);
  });
  it('forms of a table, and the form as a link opens it, also after the question is gone', async () => {
    const [first, second, silent] = [await fresh('F first'), await fresh('F second'), await fresh('F silent')];
    const { id: placesId, fieldIds } = await w.must('ada', 'POST', `${w.inBase}/tables`, { name: 'Places', fields: [{ name: 'Town', type: 'text', options: {} }, { name: 'Open', type: 'number', options: { precision: 0 } }] });
    const isOpen = fieldIds[1] as FieldId;
    const link = await w.link(w.tasks, placesId, 'Place');
    const whole = form(question(first), question(second, { showIf: when(first, 'gt', 1) }), question(silent, { asked: false, defaultValue: 3 }), question(link, { linkChoices: when(isOpen, 'gt', 0) }));
    const id = await view(whole, 'Order');
    expect(await usedBy(first)).toEqual(['view Order: question, questionCondition']);
    expect(await usedBy(silent)).toEqual(['view Order: filledIn']);
    expect(await usedBy(isOpen)).toEqual(['view Order: choices']);
    await w.must('ada', 'POST', `${w.inBase}/forms/${id}/links`, { name: 'Fair' });
    expect(await usedBy(second)).toEqual(['view Order: question, openLink']);
    await w.must('ada', 'PUT', `${w.inBase}/tables/${w.tasks}/views/${id}`, { config: form(question(first)) });
    expect(await usedBy(second)).toEqual(['view Order: openLink']);
    expect(await usedBy(isOpen)).toEqual(['view Order: openLink']);
  });
  it('pages: every place on them, and whether that is published', async () => {
    const [a, b, c] = [await fresh('P a'), await fresh('P b'), await fresh('P c', 'singleSelect', { options: [{ id: newId('option'), name: 'A', color: 'blue' }] })];
    const listed = list(source(w.tasks, [a, { fieldId: b, shown: false }, c], { filter: when(b, 'gt', 1), rows: [[a, c], [b]] }), { userFilters: [c], layout: { as: 'kanban', stackFieldId: c, coverFieldId: null } });
    const id = await w.page(listed, 'List');
    const measured = { source: source(w.tasks, [{ fieldId: a, shown: false }, { fieldId: c, shown: false }]), measure: { how: 'sum', fieldId: a } };
    await w.draft(dashboard({ kind: 'number', ...measured }, { kind: 'chart', ...measured, shape: 'bar', groupBy: c, splitBy: c, interval: null }), 'ada', 'Numbers');
    await w.page({ ...form(question(a), question(b, { asked: false, defaultValue: 1 })), tableId: w.tasks }, 'Ask');
    expect(await usedBy(a)).toEqual(['page List: both: shown', 'page Numbers: draft: measure', 'page Ask: both: question']);
    expect(await usedBy(b)).toEqual(['page List: both: condition', 'page Ask: both: filledIn']);
    expect(await usedBy(c)).toEqual(['page List: both: shown, stack, userFilter', 'page Numbers: draft: chartGroup, chartSplit']);
    await w.save(id, list(source(w.tasks, [a])));
    expect(await usedBy(b)).toEqual(['page List: published: condition', 'page Ask: both: filledIn']);
    expect((await ask(b)).usedBy.groups).toMatchObject([{ kind: 'page', items: [{ id, type: 'list', interface: { id: w.portal, name: 'Portal' }, mayBuild: true }, { type: 'form' }] }]);
  });
  it('extensions: on a page as a page, in the base as a place', async () => {
    const [title, limit] = [await fresh('E title', 'text', {}), await fresh('E limit')];
    const chosen = { key: 'tasks', fields: { title: [title] }, source: source(w.tasks, [title, { fieldId: limit, shown: false }], { filter: when(limit, 'gt', 1), sort: [{ fieldId: limit, direction: 'asc' }] }) };
    const extension = await w.extension();
    const place = await w.place(w.use(extension, [chosen]), 'Wall');
    await w.draft(w.extensionPage(extension, [chosen]), 'ada', 'With board');
    expect(await usedBy(title)).toEqual(['page With board: draft: extension', 'extension Wall: field']);
    expect(await usedBy(limit)).toEqual(['page With board: draft: condition, sort', 'extension Wall: condition, sort']);
    expect((await ask(title)).usedBy.groups).toMatchObject([{ kind: 'page' }, { kind: 'extension', items: [{ id: place, extension: 'Board' }] }]);
  });
  it('access rules, for a field and for records', async () => {
    const [kept, group] = [await fresh('R kept'), await w.must('ada', 'POST', '/groups', { name: 'Crew' })];
    await w.must('ada', 'PUT', `${w.inBase}/field-rules`, { principal: { type: 'group', id: group.id }, fieldId: kept, access: 'readOnly' });
    await w.must('ada', 'PUT', `${w.inBase}/field-rules`, { principal: { type: 'role', id: 'viewer' }, fieldId: kept, access: 'hidden' });
    await w.recordRule('guest', w.tasks, when(kept, 'gt', 1));
    expect((await usedBy(kept)).sort()).toEqual(['rule group Crew: readOnly', 'rule role null: hidden', 'rule user guest: records']);
    expect((await ask(kept)).usedBy.groups).toMatchObject([{ kind: 'rule', count: 3 }]);
  });
});

describe('automations', () => {
  const branch = (fieldId: FieldId): StepConditionGroup => ({ match: 'all', items: [{ left: from('trigger', 'cells', fieldId), operator: 'gt', value: 1 }] });
  it('say in which step and for what, with the numbers of the editor, and in which version', async () => {
    const [a, b] = [await fresh('A one'), await fresh('A two')];
    const find = step({ type: 'findRecords', tableId: w.tasks, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: a, operator: 'gt', value: 1 }] } } }, newId('step'), 'The big ones');
    const inside = step({ type: 'sortList', list: from(find.id, 'records'), by: [{ path: ['cells', a], direction: 'asc' }] });
    const steps = [
      find, update(w.tasks, from('trigger', 'id'), { [a]: say(1), [b]: from('trigger', 'cells', a) }), create(w.tasks, { [a]: say(2) }, { uniqueBy: [a] }), script(`record.getCellValue('${a}')`),
      step({ type: 'conditional', branches: [{ name: 'Yes', description: '', when: branch(a), steps: [] }, { name: 'No', description: '', when: null, steps: [inside] }] }),
    ];
    const id = await w.automation({ type: 'cellChanged', tableId: w.tasks, fieldId: a, from: null, to: when(a, 'gt', 3) }, steps, 'Everything');
    expect(await usedBy(a)).toEqual(['automation Everything: both: trigger trigger, trigger triggerCondition, 1 search, 2 write, 2 value, 3 write, 3 uniqueKey, 4 script, 5 condition, 5b.1 sort']);
    expect((await ask(a)).usedBy.groups).toMatchObject([{ kind: 'automation', items: [{ id, state: 'on', spots: expect.arrayContaining([expect.objectContaining({ role: 'trigger', stepId: null, type: 'cellChanged' }), expect.objectContaining({ role: 'search', stepId: find.id, type: 'findRecords', description: 'The big ones' })]) }] }]);
    await w.must('ada', 'PATCH', `${w.inBase}/automations/${id}`, { draft: { trigger: { type: 'recordCreated', tableId: w.tasks }, steps: [find] } });
    expect(await usedBy(a)).toEqual(['automation Everything: both: 1 search, trigger trigger published, trigger triggerCondition published, 2 write published, 2 value published, 3 write published, 3 uniqueKey published, 4 script published, 5 condition published, 5b.1 sort published']);
    expect(await usedBy(b)).toEqual(['automation Everything: published: 2 write']);
  });
  it('a name in quotes in a script is a guess, and stands apart', async () => {
    const [named, other] = [await fresh('Weight, "net"'), await fresh('Unnamed')];
    await w.automation({ type: 'recordCreated', tableId: w.tasks }, [script('record.getCellValue(\'Weight, "net"\'); // Unnamed')], 'Reader');
    const answer = await ask(named);
    expect(answer.usedBy).toEqual({ count: 0, groups: [], hidden: false });
    expect(lines(answer.mayUse)).toEqual(['automation Reader: both: 1 scriptName']);
    expect((await ask(other)).mayUse.count).toBe(0);
  });
  it('what somebody wrote about a step is no use, and in the trash nothing counts', async () => {
    const field = await fresh('A quiet');
    await w.automation({ type: 'recordCreated', tableId: w.tasks }, [{ ...create(w.log, {}), description: `See ${field}` }], 'Talks');
    expect(await usedBy(field)).toEqual([]);
    const id = await w.automation({ type: 'recordUpdated', tableId: w.tasks, viewId: null, fieldIds: [field] }, [create(w.log, {})], 'Waits');
    expect(await usedBy(field)).toEqual(['automation Waits: both: trigger trigger']);
    await w.must('ada', 'DELETE', `${w.inBase}/automations/${id}`);
    expect(await usedBy(field)).toEqual([]);
  });
  it('are what a button is made of', async () => {
    const id = await w.automation({ type: 'buttonClicked', tableId: w.tasks }, [create(w.log, {})], 'Pressed');
    const button = await fresh('Go', 'button', { label: 'Go', color: 'blue', automationId: id });
    const { uses } = await ask(button);
    expect(uses).toMatchObject({ count: 1, hidden: false, groups: [{ kind: 'automation', items: [{ id, name: 'Pressed', state: 'on', spots: [] }] }] });
  });
});
