import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FieldAccess, Step, Trigger } from '@sharetable/shared';
import { create, from, say, step, update } from '../automations/running.ts';
import { office, refused } from './office.ts';

const GONE = /does not exist any more, or .*you have no access to/;

/** Dana may build automations, but doesn't see the notes, can't change the hours and sees only some lines of the log. */
async function limited() {
  const o = await office();
  const id = await o.person('dana', 'creator', { builds: true });
  const principal = { type: 'user', id };
  const rule = (fieldId: string, access: FieldAccess) => o.must('ada', 'PUT', `${o.inBase}/field-rules`, { principal, fieldId, access });
  await rule(o.notes, 'hidden');
  await rule(o.hours, 'readOnly');
  await o.must('ada', 'PUT', `${o.inBase}/record-rules`, { principal, tableId: o.log, records: { match: 'all', items: [{ fieldId: o.entry, operator: 'is', value: 'For Dana' }] } });
  return o;
}

it('nobody builds with what they can not see or change themselves', async () => {
  const o = await limited();
  const trigger: Trigger = { type: 'recordCreated', tableId: o.tasks };
  const id = from('trigger', 'id');
  const recordId = await o.add(o.tasks, { [o.name]: 'House', [o.notes]: 'Hidden words' });
  const tries: [string, Trigger, Step[], RegExp][] = [
    ['reads a hidden field', trigger, [update(o.tasks, id, { [o.name]: from('trigger', 'cells', o.notes) })], GONE],
    ['writes a hidden field', trigger, [update(o.tasks, id, { [o.notes]: say('x') })], GONE],
    ['finds by a hidden field', trigger, [step({ type: 'findRecords', tableId: o.tasks, limit: 5, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: o.notes, operator: 'contains', value: 'a' }] } } })], GONE],
    ['waits for a hidden field', { type: 'recordUpdated', tableId: o.tasks, viewId: null, fieldIds: [o.notes] }, [], GONE],
    ['asks for a hidden field', { type: 'recordMatches', tableId: o.tasks, filter: { match: 'all', items: [{ fieldId: o.notes, operator: 'contains', value: 'a' }] } }, [], GONE],
    ['writes a field that is only for reading', trigger, [update(o.tasks, id, { [o.hours]: say(1) })], /You cannot edit “Hours”/],
    ['reads a table of which some records are hidden', { type: 'recordCreated', tableId: o.log }, [], GONE],
    ['writes into that table', trigger, [create(o.log, {})], GONE],
  ];
  for (const [what, start, steps, words] of tries) {
    const draft = { trigger: start, steps };
    const made = await o.must('dana', 'POST', o.all, { name: what, draft });
    expect(made.problems.map((one: { message: string }) => one.message), what).toEqual([expect.stringMatching(words)]);
    expect(JSON.stringify(made.problems), what).not.toContain('Notes');
    await refused(o.send('dana', 'POST', `${o.all}/${made.id}/publish`, { andSwitchOn: true }), 'invalidValue', words);
    await refused(o.send('dana', 'POST', `${o.all}/${made.id}/test`, { recordId }), 'invalidValue', words);
    // The same draft is fine for Ada, so it is only about Dana.
    expect((await o.read(made.id)).problems, what).toEqual([]);
  }
  expect(await o.runs()).toEqual([]);
});

it('a hidden field and one that never was get the same answer', async () => {
  const o = await limited();
  const words = async (fieldId: string) => (await o.must('dana', 'POST', o.all, { name: 'A', draft: { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [update(o.tasks, from('trigger', 'id'), { [fieldId]: say('x') })] } }))
    .problems.map((one: { message: string }) => one.message);
  expect(await words(o.notes)).toEqual(await words(newId('field')));
});

it('with what Dana may use it works, and what Ada has published can be switched but not published again', async () => {
  const o = await limited();
  const own = await o.must('dana', 'POST', o.all, { name: 'Own', draft: { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [update(o.tasks, from('trigger', 'id'), { [o.status]: say('Open') })] } });
  await o.must('dana', 'POST', `${o.all}/${own.id}/publish`, { andSwitchOn: true });
  await o.add(o.tasks, { [o.name]: 'House' }, 'dana');
  await o.settled();
  expect(await o.runs()).toMatchObject([{ status: 'succeeded' }]);

  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.notes) })]);
  expect(await o.must('dana', 'POST', `${o.all}/${id}/state`, { on: false })).toMatchObject({ state: 'off', liveProblems: 0 });
  await refused(o.send('dana', 'POST', `${o.all}/${id}/publish`, {}), 'invalidValue', GONE);
});

it('who may not build learns that an automation uses something, and nothing else', async () => {
  const o = await office();
  await o.person('carl', 'creator');
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.notes) })], 'Topsecret');
  const uses = async (who: string, id: string) => (await o.must(who, 'GET', `${o.inBase}/uses?id=${id}`)).warnings;
  expect(await uses('ada', o.notes)).toEqual([expect.stringContaining('“Topsecret”')]);
  for (const id of [o.tasks, o.log]) expect(await uses('carl', id)).toEqual([expect.stringMatching(/^An automation uses this/)]);
  // Of a field not even what it is, like in its list of dependencies.
  expect(await uses('carl', o.notes)).toEqual(['Something that you can’t see uses this, or may use it.']);
  expect(await uses('carl', o.hours)).toEqual([]);
  await refused(o.send('carl', 'GET', o.all), 'notAllowed');
  await refused(o.send('carl', 'GET', `${o.inBase}/runs`), 'notAllowed');
  expect(JSON.stringify(await o.must('carl', 'GET', `${o.inBase}/trash`))).not.toContain('Topsecret');
});

it('an automation in the trash is only there for people who build', async () => {
  const o = await office();
  await o.person('carl', 'creator');
  const { id } = await o.must('ada', 'POST', o.all, { name: 'Topsecret' });
  await o.must('ada', 'DELETE', `${o.all}/${id}`);
  expect(JSON.stringify(await o.must('carl', 'GET', `${o.inBase}/trash`))).not.toContain(id);
  await refused(o.send('carl', 'POST', `${o.inBase}/trash/restore`, { id }), 'notFound');
  await o.must('ada', 'POST', `${o.inBase}/trash/restore`, { id });
});
