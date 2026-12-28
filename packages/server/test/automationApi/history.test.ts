import { expect, it } from 'vitest';
import type { RunSummary } from '@sharetable/shared';
import { hourly } from '../../src/app/jobs.ts';
import { create, from, say, update } from '../automations/running.ts';
import { office, refused } from './office.ts';

const DAY = 86_400_000;
const failed = (job: string, error: unknown): void => { throw new Error(`${job}: ${String(error)}`); };

it('newest first, in pages, by automation and by how it went', async () => {
  const o = await office();
  const good = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })], 'Good');
  // A record of this name is never there.
  const bad = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [update(o.tasks, from('trigger', 'cells', o.name), { [o.name]: say('x') })], 'Bad');
  for (const start of [0, 30]) await o.must('ada', 'POST', o.records(o.tasks), { records: Array.from({ length: 30 }, (_, i) => ({ fields: { [o.name]: `Task ${start + i}` } })) });
  await o.settled();

  const pages: RunSummary[][] = [];
  for (let next: string | null = '', query = ''; next !== null; query = `?before=${next}`) {
    const page: { runs: RunSummary[]; next: string | null } = await o.must('ada', 'GET', `${o.inBase}/runs${query}`);
    pages.push(page.runs);
    next = page.next;
  }
  expect(pages.map((page) => page.length)).toEqual([50, 50, 20]);
  const all = pages.flat();
  expect(new Set(all.map((run) => run.id)).size).toBe(120);
  const order = o.db.prepare('SELECT id FROM runs ORDER BY seq DESC').all().map((row) => row['id']);
  expect(all.map((run) => run.id)).toEqual(order);

  expect((await o.runs(`?automationId=${good}`)).every((run) => run.automationId === good && run.status === 'succeeded')).toBe(true);
  const broken = await o.runs('?status=failed');
  expect(broken).toHaveLength(50);
  expect(broken.every((run) => run.automationId === bad && run.automationName === 'Bad' && run.error)).toBe(true);
  expect(await o.runs('?status=running')).toEqual([]);
  expect(await o.runs(`?automationId=${good}&status=failed`)).toEqual([]);
});

it('one run shows what each step read and gave, who started it, and by which automation', async () => {
  const o = await office();
  await o.person('ed', 'editor');
  const first = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })], 'First');
  const second = await o.automation({ type: 'recordCreated', tableId: o.log }, [update(o.log, from('trigger', 'id'), { [o.entry]: say('Seen') })], 'Second');
  const recordId = await o.add(o.tasks, { [o.name]: 'House' }, 'ed');
  await o.settled();
  const [after, before] = await o.runs();
  const run = await o.run(before?.id ?? '');
  expect(run).toMatchObject({ automationId: first, startedBy: { name: 'ed' }, causedBy: null, record: { id: recordId, name: 'House' }, trigger: { id: recordId, cells: { [o.name]: 'House' } }, steps: [{ status: 'succeeded', output: { cells: { [o.entry]: 'House' } } }] });
  expect(await o.run(after?.id ?? '')).toMatchObject({ automationId: second, startedBy: null, causedBy: { automationId: first, name: 'First', runId: run.id, isThere: true }, record: { name: 'Seen' } });
  o.db.prepare('UPDATE automations SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), first);
  expect(await o.run(after?.id ?? '')).toMatchObject({ causedBy: { name: 'First', isThere: false } });
});

it('again: the same data and the version that is live now', async () => {
  const o = await office();
  const trigger = { type: 'recordCreated', tableId: o.tasks } as const;
  const id = await o.automation(trigger, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })]);
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  await o.settled();
  await o.change(recordId, { [o.name]: 'Renamed' });
  const [first] = await o.runs();
  const again = `${o.inBase}/runs/${first?.id}/again`;
  await o.draft(id, { trigger, steps: [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) }), create(o.log, { [o.entry]: say('Version 2') })] });
  await o.must('ada', 'POST', `${o.all}/${id}/publish`, {});
  const { runId } = await o.must('ada', 'POST', again);
  await o.settled();
  expect(await o.run(runId)).toMatchObject({ status: 'succeeded', version: 2, rerunOf: first?.id, isTest: false, startedBy: { name: 'Ada' } });
  expect(await o.column(o.log, o.entry)).toEqual(['House', 'House', 'Version 2']);
  // Its data would not fit any more.
  await o.draft(id, { trigger: { type: 'recordCreated', tableId: o.log }, steps: [] });
  await o.must('ada', 'POST', `${o.all}/${id}/publish`, {});
  await refused(o.send('ada', 'POST', again), 'conflict', 'another way');
});

it('one that waits is stopped before it starts, which is no reason to tell the Owners, and one that is over can not be stopped', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('x') })]);
  const recordId = await o.add(o.tasks, {});
  await o.settled();
  const [done] = await o.runs();
  await refused(o.send('ada', 'POST', `${o.inBase}/runs/${done?.id}/stop`), 'conflict', 'over already');
  // Not woken: it waits as if others were in front of it.
  o.db.prepare(`INSERT INTO runs (id, automation_id, version, start_key, record_id, trigger_data, cause, status, queued_at) VALUES ('run00000000000001', ?, 1, 'person:x', ?, '{}', '{"userId":null,"via":"app"}', 'queued', ?)`).run(id, recordId, new Date(o.clock.ms).toISOString());
  await o.must('ada', 'POST', `${o.inBase}/runs/run00000000000001/stop`);
  expect(await o.run('run00000000000001')).toMatchObject({ status: 'interrupted', steps: [] });
  expect(await o.runs('?status=failed')).toMatchObject([{ id: 'run00000000000001' }]);
  expect(await o.column(o.log, o.entry)).toHaveLength(1);
  expect((await o.must('ada', 'GET', '/me/inbox')).alerts).toEqual([]);
});

it('old ones are removed by the hourly job, never one that is still at work', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('x') })]);
  await o.add(o.tasks, {});
  await o.settled();
  const old = `INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?, ?, 1, ?, '{}', '{"userId":null,"via":"app"}', ?, ?)`;
  const at = new Date(o.clock.ms).toISOString();
  // More than one slice, with one in the middle that is still at work.
  for (let i = 0; i < 450; i += 1) o.db.prepare(old).run(`run${String(i).padStart(14, '0')}`, id, `person:${i}`, i === 300 ? 'running' : 'succeeded', at);
  const count = (table: string) => Number(o.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.['n']);
  o.clock.ms += 90 * DAY;
  await hourly(o.running.parts, failed);
  expect(count('runs')).toBe(451);
  o.clock.ms += DAY;
  await hourly(o.running.parts, failed);
  expect(o.db.prepare('SELECT id FROM runs').all()).toEqual([{ id: 'run00000000000300' }]);
  expect(count('run_steps')).toBe(0);
  expect(count('automation_versions')).toBe(1);
});

it('what a test has run goes with the test', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('x') })]);
  o.db.prepare("UPDATE automations SET state = 'off' WHERE id = ?").run(id);
  await o.must('ada', 'POST', `${o.all}/${id}/test`, { recordId: await o.add(o.tasks, {}) });
  await o.settled();
  o.clock.ms += 91 * DAY;
  await hourly(o.running.parts, failed);
  expect(o.db.prepare('SELECT version, kind FROM automation_versions').all()).toEqual([{ version: 1, kind: 'published' }]);
});

it('old published versions go once neither the automation nor a run needs them, but never the newest', async () => {
  const o = await office();
  const id = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('x') })]);
  const versions = () => o.db.prepare('SELECT version FROM automation_versions ORDER BY version').all().map((row) => row['version']);
  const publish = () => o.must('ada', 'POST', `${o.all}/${id}/publish`, {});
  await publish();
  await publish();
  await publish();
  o.db.prepare(`INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES ('run00000000000001', ?, 2, 'person:x', '{}', '{"userId":null,"via":"app"}', 'running', ?)`).run(id, new Date(o.clock.ms).toISOString());
  await hourly(o.running.parts, failed);
  expect(versions()).toEqual([1, 2, 3, 4]);
  o.clock.ms += 91 * DAY;
  // An older one is live, as after going back.
  o.db.prepare('UPDATE automations SET live_version = 3 WHERE id = ?').run(id);
  await hourly(o.running.parts, failed);
  expect(versions()).toEqual([2, 3, 4]);
  o.db.prepare('UPDATE automations SET live_version = NULL WHERE id = ?').run(id);
  o.db.exec("UPDATE runs SET status = 'succeeded'");
  await hourly(o.running.parts, failed);
  await hourly(o.running.parts, failed);
  // The next one is called 5.
  expect(versions()).toEqual([4]);
});
