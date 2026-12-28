import { afterEach, expect, it } from 'vitest';
import { script } from '../automations/running.ts';
import { studio } from './secretStudio.ts';

let stop: (() => Promise<void>) | null = null;
afterEach(async () => { await stop?.(); stop = null; });

it('a script that still waits for its turn does not get a secret whose use was stopped meanwhile', async () => {
  const s = await studio();
  const { o } = s;
  stop = () => o.running.stop();
  await o.must('ada', 'PATCH', '/settings', { parallelAutomations: 1 });
  const slow = script("await new Promise((done) => { setTimeout(done, 1500); }); await base.getTable('Log').createRecordAsync({ Entry: input.secret('KEY').length + '' });", { secretNames: ['KEY'] });
  await o.must('ben', 'PATCH', `${o.all}/${s.id}`, { parallelRuns: 2, draft: s.draft(slow) });
  await o.must('ben', 'POST', `${o.all}/${s.id}/publish`, { andSwitchOn: true });
  await o.add(o.tasks, { [o.name]: 'One' });
  await o.add(o.tasks, { [o.name]: 'Two' });
  await expect.poll(async () => (await o.runs()).filter(({ status }) => status === 'running').length, { timeout: 5000 }).toBe(2);
  // One script is running and has the value. The other waits.
  const begun = () => o.db.prepare('SELECT count(*) AS n FROM run_steps WHERE started_at IS NOT NULL').get()?.['n'];
  await expect.poll(begun, { timeout: 5000 }).toBe(1);
  await o.must('ben', 'POST', `${o.inBase}/secrets/${s.secret}/stop`, { automationId: s.id });
  await o.settled();
  const ended = (await o.runs()).map(({ status }) => status).toSorted();
  expect(ended).toEqual(['failed', 'succeeded']);
}, 20_000);
