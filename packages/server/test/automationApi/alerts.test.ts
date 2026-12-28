import { expect, it } from 'vitest';
import { from, say, update } from '../automations/running.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';

const inbox = (o: Office, who: string) => o.must(who, 'GET', '/me/inbox');
/** Fails for every new task: a record of this name is never there. */
const failing = (o: Office, name = 'Bad') => o.automation({ type: 'recordCreated', tableId: o.tasks }, [update(o.tasks, from('trigger', 'cells', o.name), { [o.name]: say('x') })], name);

it('every Owner gets one line for each automation that counts up until it is read, and nobody else gets one', async () => {
  const o = await office();
  await o.person('ben', 'owner');
  await o.person('carl', 'creator', { builds: true });
  const id = await failing(o);
  for (const name of ['A', 'B', 'C']) await o.add(o.tasks, { [o.name]: name });
  await o.settled();
  const [newest] = await o.runs();
  for (const who of ['ada', 'ben']) expect(await inbox(o, who)).toMatchObject({ alerts: [{ automationId: id, name: 'Bad', baseName: 'Work', count: 3, unread: true, runId: newest?.id }] });
  expect((await inbox(o, 'carl')).alerts).toEqual([]);
  expect((await o.must('ada', 'GET', '/me/inbox/count')).unread).toBe(1);

  expect(await o.must('ada', 'POST', '/me/inbox/read', { alerts: [newest?.id] })).toMatchObject({ unread: 0 });
  expect((await inbox(o, 'ada')).alerts).toMatchObject([{ unread: false, count: 3 }]);
  expect((await inbox(o, 'ben')).alerts).toMatchObject([{ unread: true }]);
  // Begins anew.
  await o.add(o.tasks, { [o.name]: 'D' });
  await o.settled();
  expect((await inbox(o, 'ada')).alerts).toMatchObject([{ unread: true, count: 1 }]);
  expect((await inbox(o, 'ben')).alerts).toMatchObject([{ unread: true, count: 4 }]);
});

it('"read all" marks what was on the screen, not what came after', async () => {
  const o = await office();
  await failing(o);
  await o.add(o.tasks, { [o.name]: 'A' });
  await o.settled();
  const seen = await inbox(o, 'ada');
  await o.add(o.tasks, { [o.name]: 'B' });
  await o.settled();
  const read = (page: typeof seen) => o.must('ada', 'POST', '/me/inbox/read', { all: true, upTo: page.upTo, alerts: page.alerts.map((one: { runId: string }) => one.runId) });
  expect(await read(seen)).toMatchObject({ unread: 1 });
  expect(await read(await inbox(o, 'ada'))).toMatchObject({ unread: 0 });
});

it('a failed test tells nobody', async () => {
  const o = await office();
  const id = await failing(o);
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false });
  await o.must('ada', 'POST', `${o.all}/${id}/test`, { recordId: await o.add(o.tasks, { [o.name]: 'A' }) });
  await o.settled();
  expect(await o.runs('?status=failed')).toHaveLength(1);
  expect((await inbox(o, 'ada')).alerts).toEqual([]);
});

it('who is no longer an Owner does not see them, and an automation in the trash is silent', async () => {
  const o = await office();
  const ben = await o.person('ben', 'owner');
  const id = await failing(o);
  await o.add(o.tasks, { [o.name]: 'A' });
  await o.settled();
  await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'user', id: ben }, scope: { level: 'base', id: o.base }, role: 'editor' });
  await o.signIn('ben');
  expect((await inbox(o, 'ben')).alerts).toEqual([]);
  expect((await o.must('ben', 'GET', '/me/inbox/count')).unread).toBe(0);
  await o.must('ada', 'DELETE', `${o.all}/${id}`);
  expect((await inbox(o, 'ada')).alerts).toEqual([]);
});

it('automations that start each other are stopped, and the Owner hears of that', async () => {
  const o = await office();
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [{ id: 'stp00000000000001', type: 'createRecord', description: '', tableId: o.tasks, fields: {}, uniqueBy: [], whenExists: 'addOnly' }], 'Endless');
  await o.add(o.tasks, {});
  await o.settled();
  expect((await o.runs())[0]).toMatchObject({ status: 'stoppedLoop' });
  expect((await inbox(o, 'ada')).alerts).toMatchObject([{ name: 'Endless', count: 1, unread: true }]);
});
