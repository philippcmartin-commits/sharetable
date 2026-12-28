import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Step, Trigger } from '@sharetable/shared';
import { create, from, item, say, step } from '../automations/running.ts';
import { office, refused } from './office.ts';
import type { Office } from './office.ts';

const created = (o: Office): Trigger => ({ type: 'recordCreated', tableId: o.tasks });
const make = async (o: Office, trigger: object, steps: object[]): Promise<string> => (await o.must('ada', 'POST', o.all, { name: 'A', draft: { trigger, steps } })).id;
const test = async (o: Office, id: string, body: object) => {
  const { runId } = await o.must('ada', 'POST', `${o.all}/${id}/test`, body);
  await o.settled();
  return o.run(runId);
};

it('runs the draft with a record as it is now, without publishing it', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const id = await make(o, created(o), [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })]);
  await o.change(recordId, { [o.name]: 'House 2' });
  const run = await test(o, id, { recordId });
  expect(run).toMatchObject({ status: 'succeeded', isTest: true, onlyStep: null, record: { tableId: o.tasks, id: recordId, name: 'House 2' }, startedBy: { name: 'Ada' }, causedBy: null, steps: [{ status: 'succeeded' }] });
  expect(await o.column(o.log, o.entry)).toEqual(['House 2']);
  expect(await o.read(id)).toMatchObject({ state: 'off', liveVersion: null, lastRun: null });
  await refused(o.send('ada', 'POST', `${o.inBase}/runs/${run.id}/again`), 'conflict', 'was a test');
});

it('one step takes what the run before gave, and gaps in other steps are no matter', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const first = create(o.log, { [o.entry]: from('trigger', 'cells', o.name) });
  const second = create(o.log, { [o.entry]: from(first.id, 'id') });
  const id = await make(o, created(o), [first, second]);
  const whole = await test(o, id, { recordId });
  const unfinished = { id: newId('step'), type: 'createRecord' };
  await o.draft(id, { trigger: created(o), steps: [first, second, unfinished as Step] });
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId }), 'invalidValue', 'Choose a table');
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId, stepId: unfinished.id }), 'invalidValue', 'Choose a table');
  const one = await test(o, id, { stepId: second.id, earlier: whole.id });
  expect(one).toMatchObject({ status: 'succeeded', onlyStep: second.id, record: { id: recordId }, steps: [{ stepId: second.id, status: 'succeeded' }] });
  expect((await o.column(o.log, o.entry)).filter((entry) => String(entry).startsWith('rec'))).toHaveLength(2);
  // What was run is still shown as it was, although the draft goes on.
  expect(one.definition.steps).toHaveLength(3);
  expect((await o.run(whole.id)).definition.steps).toHaveLength(2);
});

it('a step in a repeating group needs the list of the group', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const loop = newId('step');
  const inner = create(o.log, { [o.entry]: item(loop, 'cells', o.name) });
  const find = step({ type: 'findRecords', tableId: o.tasks, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items: [] } } });
  const id = await make(o, created(o), [find, { id: loop, type: 'repeat', steps: [inner] }]);
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId, stepId: inner.id }), 'invalidValue', 'list');
  await o.draft(id, { trigger: created(o), steps: [find, step({ type: 'repeat', items: from(find.id, 'records'), steps: [inner] }, loop)] });
  const whole = await test(o, id, { recordId });
  expect(await test(o, id, { stepId: inner.id, earlier: whole.id })).toMatchObject({ status: 'succeeded' });
  expect(await o.column(o.log, o.entry)).toEqual(['House', 'House']);
});

it('a schedule counts as planned for now, a button has the person who tests', async () => {
  const o = await office();
  const plan = await make(o, { type: 'schedule', schedule: { every: 'hours', step: 2, start: '2026-12-14T08:00:00.000Z' }, missed: 'skip' }, [create(o.log, { [o.entry]: from('trigger', 'schedule', 'next') })]);
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  await refused(o.send('ada', 'POST', `${o.all}/${plan}/test`, { recordId }), 'invalidValue', 'no record');
  expect(await test(o, plan, {})).toMatchObject({ status: 'succeeded', record: null, trigger: { schedule: { plannedFor: '2026-12-14T09:00:00.000Z', next: '2026-12-14T10:00:00.000Z' } } });
  const button = await make(o, { type: 'buttonClicked', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'actingUser', 'name') })]);
  await refused(o.send('ada', 'POST', `${o.all}/${button}/test`, {}), 'invalidValue', 'Choose a record');
  await test(o, button, { recordId });
  expect((await o.column(o.log, o.entry)).at(-1)).toBe('Ada');
});

it('a comment as the trigger takes the newest one that fits, and never one that is made up', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const id = await make(o, { type: 'commentCreated', tableId: o.tasks, scope: 'topLevel' }, [create(o.log, { [o.entry]: from('trigger', 'comment', 'text') })]);
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId }), 'invalidValue', 'no comment');
  const say = (text: string, replyTo?: string) => o.must('ada', 'POST', `${o.records(o.tasks)}/${recordId}/comments`, { text, ...(replyTo ? { replyTo } : {}) });
  const first = await say('First words');
  o.clock.ms += 1000;
  await say('A reply', first.id);
  await test(o, id, { recordId });
  expect(await o.column(o.log, o.entry)).toEqual(['First words']);
});

it('refuses records, steps and runs that do not belong to it', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const line = await o.add(o.log, { [o.entry]: 'x' });
  const steps = [create(o.log, { [o.entry]: say('x') })];
  const [id, other] = [await make(o, created(o), steps), await make(o, created(o), steps)];
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId: line }), 'notFound');
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId: newId('record') }), 'notFound');
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId, stepId: newId('step') }), 'invalidValue', 'not in the draft');
  const theirs = await test(o, other, { recordId });
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { stepId: steps[0]?.id, earlier: theirs.id }), 'notFound');
});

it('shows the next five times of a schedule, over the change of the clocks', async () => {
  const o = await office();
  const { times } = await o.must('ada', 'POST', `${o.all}/schedule`, { schedule: { every: 'days', step: 1, start: '2027-03-26T00:00:00.000Z', times: [{ hour: 9, minute: 0 }], timeZone: 'Europe/Berlin' } });
  expect(times).toEqual(['2027-03-26T08:00:00.000Z', '2027-03-27T08:00:00.000Z', '2027-03-28T07:00:00.000Z', '2027-03-29T07:00:00.000Z', '2027-03-30T07:00:00.000Z']);
});
