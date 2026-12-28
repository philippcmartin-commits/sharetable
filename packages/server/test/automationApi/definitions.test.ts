import { expect, it } from 'vitest';
import { EMPTY_DRAFT, newId } from '@sharetable/shared';
import type { AutomationSummary } from '@sharetable/shared';
import { create, from, say } from '../automations/running.ts';
import { office, refused } from './office.ts';

const list = async (o: Awaited<ReturnType<typeof office>>): Promise<AutomationSummary[]> => (await o.must('ada', 'GET', o.all)).automations;

it('made, filled in, published, changed again and brought back from the trash', async () => {
  const o = await office();
  const made = await o.must('ada', 'POST', o.all, { name: 'Write down', section: 'Tasks' });
  expect(made).toMatchObject({ name: 'Write down', section: 'Tasks', state: 'off', liveVersion: null, live: null, hasChanges: true, trigger: null, steps: [], draft: EMPTY_DRAFT, problems: [{ stepId: null, message: 'Choose what starts it' }] });
  await refused(o.send('ada', 'POST', `${o.all}/${made.id}/publish`, {}), 'invalidValue', 'not finished');
  await refused(o.send('ada', 'POST', `${o.all}/${made.id}/state`, { on: true }), 'conflict', 'never published');

  const step = create(o.log, { [o.entry]: from('trigger', 'cells', o.name) });
  const filled = await o.draft(made.id, { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [step] });
  expect(filled).toMatchObject({ revision: made.revision + 1, problems: [], hasChanges: true, liveVersion: null });
  const live = await o.must('ada', 'POST', `${o.all}/${made.id}/publish`, {});
  expect(live).toMatchObject({ state: 'off', liveVersion: 1, hasChanges: false, live: { steps: [{ type: 'createRecord' }] } });
  expect(await o.must('ada', 'POST', `${o.all}/${made.id}/state`, { on: true })).toMatchObject({ state: 'on' });

  // What runs stays the same until it is published again.
  await o.draft(made.id, { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [create(o.log, { [o.entry]: say('Changed') })] });
  await o.add(o.tasks, { [o.name]: 'House' });
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['House']);
  expect(await list(o)).toMatchObject([{ id: made.id, hasChanges: true, liveProblems: 0, steps: ['createRecord'], trigger: 'recordCreated', lastRun: { status: 'succeeded' } }]);
  await o.must('ada', 'POST', `${o.all}/${made.id}/publish`, {});
  await o.add(o.tasks, { [o.name]: 'Garden' });
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['House', 'Changed']);

  await o.must('ada', 'DELETE', `${o.all}/${made.id}`);
  expect(await list(o)).toEqual([]);
  await refused(o.send('ada', 'GET', `${o.all}/${made.id}`), 'notFound');
  await o.add(o.tasks, { [o.name]: 'Roof' });
  expect((await o.must('ada', 'GET', `${o.inBase}/trash`)).items).toMatchObject([{ kind: 'automation', id: made.id, name: 'Write down', tableId: null }]);
  await o.must('ada', 'POST', `${o.inBase}/trash/restore`, { id: made.id });
  expect(await list(o)).toMatchObject([{ id: made.id, state: 'off', liveVersion: 2 }]);
  await o.add(o.tasks, { [o.name]: 'Cellar' });
  await o.settled();
  expect(await o.column(o.log, o.entry)).toHaveLength(2);
});

it('two people edit the same draft: the second one is told', async () => {
  const o = await office();
  await o.person('ben', 'owner');
  const { id, revision } = await o.must('ada', 'POST', o.all, { name: 'A' });
  await o.must('ben', 'PATCH', `${o.all}/${id}`, { name: 'By Ben', ifRevision: revision });
  await refused(o.send('ada', 'PATCH', `${o.all}/${id}`, { name: 'By Ada', ifRevision: revision }), 'conflict', 'Somebody else');
  await refused(o.send('ada', 'POST', `${o.all}/${id}/publish`, { ifRevision: revision }), 'conflict', 'Somebody else');
  expect(await o.read(id)).toMatchObject({ name: 'By Ben', revision: revision + 1, changedBy: { name: expect.stringMatching(/ben/i) } });
  // Moving it is no change of what somebody is editing.
  await o.must('ada', 'POST', `${o.all}/${id}/order`, { before: null, section: 'Other' });
  expect(await o.read(id)).toMatchObject({ section: 'Other', revision: revision + 1 });
});

it('order and sections', async () => {
  const o = await office();
  const ids: string[] = [];
  for (const name of ['A', 'B', 'C']) ids.push((await o.must('ada', 'POST', o.all, { name })).id);
  const [a, b, c] = ids as [string, string, string];
  const names = async () => (await list(o)).map((one) => one.name).join('');
  await o.must('ada', 'POST', `${o.all}/${c}/order`, { before: a });
  expect(await names()).toBe('CAB');
  await o.must('ada', 'POST', `${o.all}/${c}/order`, { before: null });
  expect(await names()).toBe('ABC');
  await o.must('ada', 'POST', `${o.all}/${a}/order`, { before: a, section: 'S' });
  expect(await names()).toBe('ABC');
  await refused(o.send('ada', 'POST', `${o.all}/${b}/order`, { before: newId('automation') }), 'notFound');
});

it('one of another base is as unknown as one that never was', async () => {
  const o = await office();
  const other = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
  const { id } = await o.must('ada', 'POST', o.all, { name: 'A' });
  for (const [method, path, body] of [['GET', ''], ['PATCH', '', { name: 'x' }], ['DELETE', ''], ['POST', '/publish', {}], ['POST', '/state', { on: false }], ['POST', '/test', {}], ['POST', '/order', { before: null }]] as const) {
    await refused(o.send('ada', method, `/bases/${other}/automations/${id}${path}`, body), 'notFound');
  }
  expect(await o.read(id)).toMatchObject({ name: 'A' });
});

it('the audit log says which automation, without its name or any values', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('Very secret value') })], 'Write down');
  const recordId = await o.add(o.tasks, { [o.name]: 'Secret house' });
  await o.settled();
  await o.must('ada', 'POST', `${o.all}/${id}/test`, { recordId });
  await o.settled();
  const run = (await o.runs()).find((one) => !one.isTest);
  await o.must('ada', 'POST', `${o.inBase}/runs/${run?.id}/again`);
  await o.settled();
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false });
  await o.must('ada', 'DELETE', `${o.all}/${id}`);
  const entries = (await o.must('ada', 'GET', '/audit')).entries.filter((one: { action: string }) => /automation|run/i.test(one.action)).reverse();
  expect(entries.map((one: { action: string }) => one.action)).toEqual(['createAutomation', 'publishAutomation', 'testAutomation', 'runAgain', 'switchAutomation', 'removeAutomation']);
  for (const one of entries) expect([one.targetId, one.details.automationId]).toContain(id);
  expect(JSON.stringify(entries)).not.toContain('Write down');
  expect(JSON.stringify(entries)).not.toMatch(/secret/i);
});
