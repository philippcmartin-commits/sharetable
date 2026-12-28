import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { AutomationDraft, Expression, FilterGroup, Id, Step, Trigger } from '@sharetable/shared';
import { call, create, from, item, say, step, text, update } from '../automations/running.ts';
import { office, refused } from './office.ts';
import type { Office } from './office.ts';

const grid = (filter: FilterGroup | null) => ({ type: 'grid', filter, sort: [], fields: [], color: null, group: [], rowHeight: 'short' });
const makeView = async (o: Office, filter: FilterGroup | null, more: object = {}): Promise<Id<'view'>> => (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/views`, { name: 'V', config: grid(filter), ...more })).id;
/** What is wrong with this draft, as [step or null, path, message]. */
async function wrong(o: Office, draft: AutomationDraft, who = 'ada'): Promise<unknown[]> {
  const { id } = await o.must(who, 'POST', o.all, { name: 'A', draft });
  return (await o.read(id, who)).problems.map(({ stepId, path, message }) => [stepId === null ? null : draft.steps.findIndex((one) => one.id === stepId), path.join('.'), message]);
}
const problem = (at: number | null, path: string, words: string) => [at, path, expect.stringContaining(words)];

it('names every setting that can not work, with its step', async () => {
  const o = await office();
  const trigger: Trigger = { type: 'recordCreated', tableId: o.tasks };
  const id = from('trigger', 'id');
  const formula = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Twice', type: 'formula', options: { formula: `{${o.hours}} * 2` } })).id as Id<'field'>;
  const [noTable, noField] = [newId('table'), newId('field')];
  expect(await wrong(o, { trigger: { type: 'recordCreated', tableId: noTable }, steps: [] })).toEqual([problem(null, 'tableId', 'does not exist')]);
  expect(await wrong(o, { trigger, steps: [
    create(noTable, {}),
    update(o.tasks, id, { [noField]: say('x') }),
    update(o.tasks, id, { [o.entry]: say('x') }),
    update(o.tasks, id, { [formula]: say(1) }),
    update(o.tasks, id, { [o.name]: { add: say('x') } }),
    update(o.tasks, id, { [o.name]: from('trigger', 'cells', noField) }),
    update(o.log, id, { [o.entry]: say('x') }),
    update(o.tasks, id, { [o.hours]: say('many') }),
    update(o.tasks, id, { [o.status]: say('Nowhere') }),
    update(o.tasks, say('House'), { [o.name]: say('x') }),
    update(o.tasks, id, { [o.name]: text('In ', call('nameOf', say(noTable))) }),
    update(o.tasks, id, { [o.name]: call('nameOf', say(o.tasks)) }),
  ] })).toEqual([
    problem(0, 'tableId', 'does not exist'), problem(1, `fields.${noField}`, 'does not exist'), problem(2, `fields.${o.entry}`, 'another table'), problem(3, `fields.${formula}`, 'filled by itself'),
    problem(4, `fields.${o.name}`, 'takes one'), problem(5, `fields.${o.name}`, 'does not exist'), problem(6, 'recordId', 'another table'), problem(7, `fields.${o.hours}`, 'Hours'),
    problem(8, `fields.${o.status}`, 'no option'), problem(9, 'recordId', 'which record'),
    problem(10, `fields.${o.name}`, 'does not exist'),
  ]);
});

it('says nothing about what may work: texts that could be numbers, results of earlier steps, items of a list', async () => {
  const o = await office();
  const find = step({ type: 'findRecords', tableId: o.tasks, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: o.name, operator: 'is', value: { expr: from('trigger', 'cells', o.name), timeZone: null } }] } } });
  const loop = newId('step');
  const inner = update(o.tasks, item(loop, 'id'), { [o.hours]: from('trigger', 'cells', o.notes), [o.status]: from('trigger', 'cells', o.notes), [o.name]: text('Copy of ', item(loop, 'cells', o.name)) });
  const steps: Step[] = [find, step({ type: 'repeat', items: from(find.id, 'records'), steps: [inner] }, loop)];
  expect(await wrong(o, { trigger: { type: 'recordCreated', tableId: o.tasks }, steps })).toEqual([]);
});

it('views: gone, of a person, a form, or asking who is looking', async () => {
  const o = await office();
  const mine: FilterGroup = { match: 'all', items: [{ fieldId: o.name, operator: 'is', value: 'x' }] };
  const people = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Lead', type: 'singleUser', options: {} })).id;
  const enters = async (viewId: Id<'view'>) => wrong(o, { trigger: { type: 'recordEntersView', tableId: o.tasks, viewId }, steps: [] });
  expect(await enters(await makeView(o, mine))).toEqual([]);
  expect(await enters(newId('view'))).toEqual([problem(null, 'viewId', 'does not exist')]);
  expect(await enters(await makeView(o, null, { personal: true }))).toEqual([problem(null, 'viewId', 'belongs to you alone')]);
  expect(await enters(await makeView(o, { match: 'all', items: [{ fieldId: people, operator: 'is', value: { actor: 'currentUser' } }] } as FilterGroup))).toEqual([problem(null, 'viewId', 'who is looking')]);
  const form = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/views`, { name: 'F', config: { type: 'form', fields: [], title: 'F', intro: '', thanks: '' } })).id;
  expect(await enters(form)).toEqual([problem(null, 'viewId', 'form shows no records')]);
});

it('of the running version: the list says how much of it is broken, and nothing is switched off', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.notes) })]);
  expect((await o.must('ada', 'GET', `${o.inBase}/uses?id=${o.notes}`)).warnings).toEqual([expect.stringMatching(/The automation “A” uses this/)]);
  await o.must('ada', 'DELETE', `${o.inBase}/tables/${o.tasks}/fields/${o.notes}`);
  expect((await o.must('ada', 'GET', o.all)).automations).toMatchObject([{ id, state: 'on', liveProblems: 1 }]);
  await o.must('ada', 'POST', `${o.inBase}/trash/restore`, { id: o.notes });
  expect((await o.must('ada', 'GET', o.all)).automations).toMatchObject([{ liveProblems: 0 }]);
});

it('a reference to something the step before does not give is found, however deep it is', async () => {
  const o = await office();
  const first = create(o.log, { [o.entry]: say('x') });
  const later: Expression = text('See ', call('first', from(first.id, 'cells', o.name)));
  await refused(o.must('ada', 'POST', o.all, { name: 'A', draft: { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [first, update(o.log, from(first.id, 'id'), { [o.entry]: later })] } })
    .then(({ id }) => o.send('ada', 'POST', `${o.all}/${id}/publish`, {})), 'invalidValue', 'in another table');
});
