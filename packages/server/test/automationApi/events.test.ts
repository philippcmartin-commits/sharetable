import { expect, it } from 'vitest';
import type { FilterGroup, Id } from '@sharetable/shared';
import { clockRounds } from '../../src/app/jobs.ts';
import { create, from, say, step, update } from '../automations/running.ts';
import { office, refused } from './office.ts';
import type { Office } from './office.ts';

const line = (o: Office, text = 'x') => create(o.log, { [o.entry]: say(text) });
const is = (fieldId: Id<'field'>, value: string): FilterGroup => ({ match: 'all', items: [{ fieldId, operator: 'is', value }] });

it('a record is changed and the effect is there: conditions, find, repeat', async () => {
  const o = await office();
  for (const name of ['House', 'House', 'Garden']) await o.add(o.tasks, { [o.name]: name });
  const find = step({ type: 'findRecords', tableId: o.tasks, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: o.name, operator: 'is', value: { expr: from('trigger', 'cells', o.name), timeZone: null } }] } } });
  const loop = 'stp00000000000001' as const;
  const steps = [find, step({ type: 'repeat', items: from(find.id, 'records'), steps: [update(o.tasks, { k: 'item', loop, path: ['id'] }, { [o.notes]: say('Seen') })] }, loop)];
  await o.automation({ type: 'recordMatches', tableId: o.tasks, filter: is(o.notes, 'Go') }, steps);
  const [first] = o.db.prepare('SELECT id FROM records WHERE table_id = ? ORDER BY rowid').all(o.tasks).map((row) => String(row['id']));
  await o.change(first ?? '', { [o.notes]: 'Go' });
  await o.settled();
  expect((await o.column(o.tasks, o.notes)).filter((note) => note === 'Seen')).toHaveLength(2);
});

it('published while an event waits: it still counts for the version before', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  const trigger = { type: 'recordUpdated', tableId: o.tasks, viewId: null, fieldIds: 'all' } as const;
  const id = await o.automation(trigger, [line(o, 'Version 1')]);
  await o.draft(id, { trigger, steps: [line(o, 'Version 2')] });
  const publish = o.send('ada', 'POST', `${o.all}/${id}/publish`, {});
  // Right in front of the publishing, without a turn for the matcher in between.
  const { automations } = o.running.parts;
  const real = automations.publish.bind(automations);
  automations.publish = async (...asked) => { o.saveNow(recordId, { [o.name]: 'Changed' }); await real(...asked); };
  expect((await publish).status).toBe(200);
  o.saveNow(recordId, { [o.name]: 'Again' });
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['Version 1', 'Version 2']);
});

it('switched on: what fits already starts nothing, and what happened while it was off neither', async () => {
  const o = await office();
  const recordId = await o.add(o.tasks, { [o.name]: 'House', [o.notes]: 'Go' });
  const id = await o.automation({ type: 'recordMatches', tableId: o.tasks, filter: is(o.notes, 'Go') }, [line(o)]);
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false });
  await o.change(recordId, { [o.notes]: 'Stop' });
  await o.change(recordId, { [o.notes]: 'Go' });
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: true });
  await o.settled();
  expect(await o.runs()).toEqual([]);
  await o.change(recordId, { [o.notes]: 'Stop' });
  await o.change(recordId, { [o.notes]: 'Go' });
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
});

it('paused because one record starts it all the time: publishing leaves it paused, switching on ends that', async () => {
  const o = await office();
  await o.must('ada', 'PATCH', '/settings', { maxRunsPerRecordPerMinute: 3 });
  const trigger = { type: 'recordUpdated', tableId: o.tasks, viewId: null, fieldIds: 'all' } as const;
  const id = await o.automation(trigger, [line(o)]);
  const recordId = await o.add(o.tasks, {});
  for (let i = 0; i < 5; i += 1) await o.change(recordId, { [o.name]: `${i}` });
  await o.settled();
  expect(await o.read(id)).toMatchObject({ state: 'pausedLoop', stateReason: expect.stringContaining('3 times') });
  expect(await o.runs()).toHaveLength(3);
  await refused(o.send('ada', 'POST', `${o.inBase}/runs/${(await o.runs())[0]?.id}/again`), 'conflict', 'paused');
  expect(await o.must('ada', 'POST', `${o.all}/${id}/publish`, {})).toMatchObject({ state: 'pausedLoop', liveVersion: 2 });
  o.clock.ms += 61_000;
  expect(await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: true })).toMatchObject({ state: 'on', stateReason: '' });
  await o.change(recordId, { [o.name]: 'Later' });
  await o.settled();
  expect(await o.runs()).toHaveLength(4);
});

it('a schedule runs at its time, and shows the next one only while it is on', async () => {
  const o = await office();
  const id = await o.automation({ type: 'schedule', schedule: { every: 'hours', step: 2, start: '2026-12-14T08:00:00.000Z' }, missed: 'runOnceLate' }, [line(o)]);
  expect(await o.read(id)).toMatchObject({ nextAt: '2026-12-14T10:00:00.000Z' });
  const { automations } = o.running.parts;
  automations.schedule();
  await o.settled();
  expect(await o.runs()).toEqual([]);
  o.clock.ms += 3_600_000;
  automations.schedule();
  await o.settled();
  expect(await o.runs()).toMatchObject([{ status: 'succeeded', late: false, record: null }]);
  expect(await o.read(id)).toMatchObject({ nextAt: '2026-12-14T12:00:00.000Z' });
  expect(await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: false })).toMatchObject({ nextAt: null });
  o.clock.ms += 7_200_000;
  automations.schedule();
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
});

it('a condition with today begins to fit at midnight, although nobody changes anything', async () => {
  const o = await office();
  const due = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Due', type: 'date', options: { format: 'iso' } })).id as Id<'field'>;
  await o.add(o.tasks, { [due]: '2026-12-14' });
  await o.automation({ type: 'recordMatches', tableId: o.tasks, filter: { match: 'all', items: [{ fieldId: due, operator: 'lt', value: { mode: 'today', timeZone: 'Europe/Berlin' } }] } }, [line(o)]);
  const round = clockRounds(o.running.parts, (job, error) => { throw new Error(`${job}: ${String(error)}`); });
  await round();
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual([]);
  o.clock.ms = Date.parse('2026-12-14T23:05:00.000Z');
  await o.signIn('ada');
  await round();
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['x']);
});

it('in a base in the trash nothing starts, and nothing is made up for when it comes back', async () => {
  const o = await office();
  await o.automation({ type: 'schedule', schedule: { every: 'hours', step: 1, start: '2026-12-14T08:00:00.000Z' }, missed: 'runOnceLate' }, [line(o, 'Planned')]);
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [line(o, 'Created')]);
  await o.must('ada', 'DELETE', `${o.inBase}`);
  o.clock.ms += 3 * 3_600_000 + 60_000;
  o.running.parts.automations.schedule();
  await o.running.parts.automations.clockRound();
  await o.settled();
  await o.must('ada', 'POST', '/trash/restore', { id: o.base });
  o.running.parts.automations.schedule();
  await o.settled();
  expect(await o.runs()).toEqual([]);
  await o.add(o.tasks, {});
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['Created']);
});

it('what a request only sets off is saved apart from its entry in the audit log', async () => {
  const o = await office();
  await o.automation({ type: 'recordUpdated', tableId: o.tasks, viewId: null, fieldIds: 'all' }, [line(o)]);
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  await o.settled();
  const { automations } = o.running.parts;
  const before = automations.beforeStructure.bind(automations);
  automations.beforeStructure = (baseId) => { o.saveNow(recordId, { [o.name]: 'Changed' }); before(baseId); };
  // The events are read first, then the change itself goes wrong.
  o.db.exec("CREATE TEMP TRIGGER broken BEFORE UPDATE OF deleted_at ON fields BEGIN SELECT RAISE(ABORT, 'Broken'); END");
  expect((await o.send('ada', 'DELETE', `${o.inBase}/tables/${o.tasks}/fields/${o.notes}`)).status).toBe(500);
  await o.settled();
  expect(await o.runs()).toHaveLength(1);
  const { entries } = await o.must('ada', 'GET', '/audit');
  expect(entries.filter((one: { action: string }) => one.action === 'removeField')).toMatchObject([{ details: { result: 'failed' } }]);
});
