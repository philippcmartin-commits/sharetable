import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Step } from '@sharetable/shared';
import { create, from, say } from '../automations/running.ts';
import { office } from './office.ts';

const queued = `INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at, started_at) VALUES (?, ?, 1, ?, '{}', '{"userId":null,"via":"app"}', ?, '2026-12-14T09:00:00.000Z', ?)`;

it('goes on where it stopped: events nobody has read, runs in the queue, one that was at work, and times that were missed', async () => {
  const o = await office();
  const line = (text: string) => create(o.log, { [o.entry]: say(text) });
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })]);
  const other = await o.automation({ type: 'recordCreated', tableId: o.log }, [], 'Other');
  await o.must('ada', 'POST', `${o.all}/${other}/state`, { on: false });
  const steps = [line('First'), line('Second')];
  await o.draft(other, { trigger: { type: 'buttonClicked', tableId: o.tasks }, steps });
  await o.must('ada', 'POST', `${o.all}/${other}/publish`, {});
  await o.automation({ type: 'schedule', schedule: { every: 'hours', step: 2, start: '2026-12-14T08:00:00.000Z' }, missed: 'runOnceLate' }, [line('Planned')], 'Plan');
  const [waits, works] = [newId('run'), newId('run')];
  const { db } = o;
  db.prepare(queued.replace('?, 1,', '?, 2,')).run(works, other, 'person:1', 'running', '2026-12-14T09:00:00.000Z');
  // Its first step was done when the computer went off.
  db.prepare("INSERT INTO run_steps (run_id, path, step_id, position, status, input, output, started_at, finished_at) VALUES (?, ?1, ?1, 0, 'succeeded', '{}', '{}', 't', 't')".replaceAll('?1', `'${steps[0]?.id}'`)).run(works);
  db.prepare(queued.replace('?, 1,', '?, 2,')).run(waits, other, 'person:2', 'queued', null);
  await o.restart(() => { o.clock.ms += 5 * 3_600_000; });
  await o.settled();
  expect(await o.column(o.log, o.entry)).toHaveLength(4);
  expect((await o.column(o.log, o.entry)).toSorted()).toEqual(['First', 'Planned', 'Second', 'Second']);
  expect((await o.runs()).find((run) => run.automationName === 'Plan')).toMatchObject({ late: true, status: 'succeeded' });
  expect(await o.runs()).toHaveLength(3);
});

it('a save right before the server stops still starts its automation, once', async () => {
  const o = await office();
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })]);
  await o.add(o.tasks, { [o.name]: 'House' });
  await o.restart();
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['House']);
  await o.restart();
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
});

it('a script that was at work when the computer went off is not repeated, and the Owner is told', async () => {
  const o = await office();
  const script: Step = { id: newId('step'), type: 'runScript', description: '', code: 'return 1', inputs: {}, secretNames: [], outputs: [] };
  const id = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, [script]);
  const run = newId('run');
  o.db.prepare(queued).run(run, id, 'person:1', 'running', '2026-12-14T09:00:00.000Z');
  o.db.prepare("INSERT INTO run_steps (run_id, path, step_id, position, status, started_at) VALUES (?, ?, ?, 0, 'running', 't')").run(run, script.id, script.id);
  await o.restart();
  await o.settled();
  expect(await o.run(run)).toMatchObject({ status: 'interrupted', steps: [{ status: 'interrupted' }] });
  expect((await o.must('ada', 'GET', '/me/inbox')).alerts).toMatchObject([{ runId: run, unread: true }]);
});
