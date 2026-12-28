import { expect, it } from 'vitest';
import type { FilterGroup, Id } from '@sharetable/shared';
import { create, say } from '../automations/running.ts';
import { office, refused } from './office.ts';

const is = (fieldId: Id<'field'>, value: unknown): FilterGroup => ({ match: 'all', items: [{ fieldId, operator: 'is', value }] }) as FilterGroup;
const grid = (filter: FilterGroup | null) => ({ type: 'grid', filter, sort: [], fields: [], color: null, group: [], rowHeight: 'short' });
/** Writes a line for each record that comes into the view "Go". */
async function watched() {
  const o = await office();
  const views = `${o.inBase}/tables/${o.tasks}/views`;
  const viewId = (await o.must('ada', 'POST', views, { name: 'Go', config: grid(is(o.notes, 'Go')) })).id as Id<'view'>;
  const id = await o.automation({ type: 'recordEntersView', tableId: o.tasks, viewId }, [create(o.log, { [o.entry]: say('x') })], 'Topsecret');
  return { o, id, viewId, view: `${views}/${viewId}` };
}

it('another filter: records that are in the view because of it start nothing, those that come later do', async () => {
  const { o, view } = await watched();
  const recordId = await o.add(o.tasks, { [o.notes]: 'Now' });
  await o.must('ada', 'PUT', view, { config: grid(is(o.notes, 'Now')) });
  await o.settled();
  expect(await o.runs()).toEqual([]);
  await o.change(recordId, { [o.name]: 'Still in it' });
  await o.add(o.tasks, { [o.notes]: 'Go' });
  await o.settled();
  expect(await o.runs()).toEqual([]);
  await o.add(o.tasks, { [o.notes]: 'Now' });
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
});

it('what was saved right before another filter is judged by the filter before', async () => {
  const { o, view } = await watched();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  await o.settled();
  // In the same turn as the change of the view, so nobody has read it yet.
  const { port } = o.running.parts.automations;
  const usingView = port.usingView.bind(port);
  port.usingView = (...asked) => { o.saveNow(recordId, { [o.notes]: 'Go' }); return usingView(...asked); };
  await o.must('ada', 'PUT', view, { config: grid(is(o.notes, 'Now')) });
  await o.settled();
  expect(await o.runs()).toMatchObject([{ status: 'succeeded' }]);
});

it('a view can not ask for the current user while an automation uses it', async () => {
  const { o, id, view } = await watched();
  await o.person('carl', 'creator');
  const lead = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Lead', type: 'singleUser', options: {} })).id;
  const mine = { config: grid(is(lead, { actor: 'currentUser' })) };
  await refused(o.send('ada', 'PUT', view, mine), 'conflict', '“Topsecret”');
  const carl = await o.send('carl', 'PUT', view, mine);
  expect([carl.code, JSON.stringify(carl.body).includes('Topsecret')]).toEqual(['conflict', false]);
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false });
  await o.must('ada', 'PUT', view, mine);
  expect(await o.read(id)).toMatchObject({ liveProblems: 1 });
});

it('a deleted view starts nothing, and what fits when it comes back neither', async () => {
  const { o, id, viewId, view } = await watched();
  expect((await o.must('ada', 'GET', `${o.inBase}/uses?id=${viewId}`)).warnings).toHaveLength(1);
  await o.must('ada', 'DELETE', view);
  await o.add(o.tasks, { [o.notes]: 'Go' });
  await o.settled();
  expect(await o.read(id)).toMatchObject({ state: 'on', liveProblems: 1 });
  await o.must('ada', 'POST', `${o.inBase}/trash/restore`, { id: viewId });
  await o.settled();
  expect(await o.runs()).toEqual([]);
  await o.add(o.tasks, { [o.notes]: 'Go' });
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
});

it('a change of a field warns, and what was saved before it is judged by the old field', async () => {
  const o = await office();
  await o.automation({ type: 'recordMatches', tableId: o.tasks, filter: { match: 'all', items: [{ fieldId: o.hours, operator: 'gt', value: 5 }] } }, [create(o.log, { [o.entry]: say('x') })]);
  const field = `${o.inBase}/tables/${o.tasks}/fields/${o.hours}`;
  const dry = await o.must('ada', 'PATCH', field, { field: { type: 'text', options: {} }, dryRun: true });
  expect(dry.warnings).toContainEqual(expect.stringMatching(/The automation “A” uses this\. Check/));
  // Only another name: nothing to warn of.
  expect((await o.must('ada', 'PATCH', field, { field: { name: 'Time' } })).warnings).toEqual([]);

  const recordId = await o.add(o.tasks, { [o.hours]: 1 });
  await o.settled();
  const { automations } = o.running.parts;
  const before = automations.beforeStructure.bind(automations);
  automations.beforeStructure = (baseId) => { o.saveNow(recordId, { [o.hours]: 7 }); before(baseId); };
  await o.must('ada', 'DELETE', field);
  await o.settled();
  expect(await o.runs()).toMatchObject([{ status: 'succeeded' }]);
});
