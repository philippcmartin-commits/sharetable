import { expect, it } from 'vitest';
import type { Id } from '@toastable/shared';
import { click } from '../../src/data/automations/clicks.ts';
import { create, from, say, update } from '../automations/running.ts';
import { office, refused } from './office.ts';

/** A button in every task that writes a line, and Ed, who may change records. */
async function withButton() {
  const o = await office();
  await o.person('ed', 'editor');
  const steps = [create(o.log, { [o.entry]: from('trigger', 'actingUser', 'name') })];
  const topsecret = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, steps, 'Topsecret');
  const button = (automationId: string | null) => o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: `Go ${automationId}`, type: 'button', options: { label: 'Go', color: 'blue', automationId } }).then(({ id }) => id as Id<'field'>);
  const [fieldId, task] = [await button(topsecret), await o.add(o.tasks, { [o.name]: 'House' })];
  const place = (recordId: string) => `${o.records(o.tasks)}/${recordId}/clicks`;
  return { ...o, topsecret, button, fieldId, task, place, click: (who = 'ed', recordId: string = task, field: string = fieldId) => o.send(who, 'POST', place(recordId), { fieldId: field }) };
}

it('starts the automation as the person who clicked, and only that person can ask how it went', async () => {
  const o = await withButton();
  const { body: { runId } } = await o.click();
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['ed']);
  expect(await o.must('ed', 'GET', `${o.place(o.task)}/${runId}`)).toEqual({ status: 'done' });
  await refused(o.send('ada', 'GET', `${o.place(o.task)}/${runId}`), 'notFound');
  await refused(o.send('ed', 'GET', `${o.place(await o.add(o.tasks, {}))}/${runId}`), 'notFound');
  // A run that Ed's change started is not a click.
  await o.automation({ type: 'recordUpdated', tableId: o.tasks, viewId: null, fieldIds: 'all' }, [create(o.log, { [o.entry]: say('x') })]);
  await o.change(o.task, { [o.notes]: 'x' }, 'ed');
  await o.settled();
  const other = (await o.runs()).find((run) => run.id !== runId);
  await refused(o.send('ed', 'GET', `${o.place(o.task)}/${other?.id}`), 'notFound');
});

it('of two clicks at once one counts, also from two people, and another record is not held up', async () => {
  const o = await withButton();
  const second = await o.add(o.tasks, { [o.name]: 'Garden' });
  const codes = (await Promise.all([o.click(), o.click(), o.click('ada'), o.click('ed', second)])).map(({ status, code }) => code ?? status);
  expect(codes.toSorted()).toEqual([200, 200, 'alreadyRunning', 'alreadyRunning']);
  await o.settled();
  expect(await o.runs()).toHaveLength(2);
  // It is over, but this could still be the second half of a double-click.
  o.clock.ms += 1999;
  await refused(o.click(), 'alreadyRunning', 'just been clicked');
  o.clock.ms += 1;
  expect((await o.click()).status).toBe(200);
});

it('a click that has not become a run yet counts too, without any pause', async () => {
  const o = await withButton();
  const at = { baseId: o.base as Id<'base'>, tableId: o.tasks, recordId: o.task };
  const again = () => click(o.running.parts.store, o.gate(), at, o.fieldId, { clickPauseSeconds: 0 });
  again();
  expect(again).toThrow('still running');
  await o.settled();
  expect(again).not.toThrow();
});

it('while the run before waits, no click is taken, however long it takes', async () => {
  const o = await withButton();
  const { body: { runId } } = await o.click();
  await o.settled();
  // As if it was still at work.
  o.db.prepare("UPDATE runs SET status = 'running', finished_at = NULL WHERE id = ?").run(runId);
  o.clock.ms += 3_600_000;
  await refused(o.click(), 'alreadyRunning', 'still running');
  o.db.prepare("UPDATE runs SET status = 'failed', finished_at = 'x' WHERE id = ?").run(runId);
  expect(await o.must('ed', 'GET', `${o.place(o.task)}/${runId}`)).toEqual({ status: 'failed' });
  expect((await o.click()).status).toBe(200);
});

it('refuses what can not start, without naming the automation', async () => {
  const o = await withButton();
  await o.person('vic', 'viewer');
  await refused(o.click('vic'), 'notAllowed');
  await refused(o.click('ed', o.task, o.name), 'notFound');
  await refused(o.click('ed', o.task, await o.button(null)), 'conflict', 'does not start anything');
  const opens = await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Opens', type: 'button', options: { label: 'Map', color: 'blue', automationId: null, address: { formula: '"https://example.com"' } } });
  await refused(o.click('ed', o.task, opens.id), 'conflict', 'opens an address and starts nothing');
  const wrongKind = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, {})]);
  await refused(o.click('ed', o.task, await o.button(wrongKind)), 'conflict', 'does not wait for a click');
  await o.must('ada', 'POST', `${o.all}/${o.topsecret}/state`, { on: false });
  const off = await o.click();
  expect([off.code, JSON.stringify(off.body).includes('Topsecret')]).toEqual(['conflict', false]);
  await o.must('ada', 'DELETE', `${o.all}/${o.topsecret}`);
  await refused(o.click(), 'conflict', 'does not start anything');
  await o.settled();
  // Making the records was no click.
  expect((await o.runs()).filter((run) => run.automationId === o.topsecret)).toEqual([]);
});

it('a hidden button and a hidden record are not there', async () => {
  const o = await withButton();
  const id = await o.person('fay', 'editor');
  const principal = { type: 'user', id };
  await o.must('ada', 'PUT', `${o.inBase}/record-rules`, { principal, tableId: o.tasks, records: { match: 'all', items: [{ fieldId: o.name, operator: 'is', value: 'Garden' }] } });
  await refused(o.click('fay'), 'notFound');
  const garden = await o.add(o.tasks, { [o.name]: 'Garden' });
  expect((await o.click('fay', garden)).status).toBe(200);
  await o.must('ada', 'PUT', `${o.inBase}/field-rules`, { principal, fieldId: o.fieldId, access: 'hidden' });
  o.clock.ms += 60_000;
  await refused(o.click('fay', garden), 'notFound', 'button');
});

it('a button that switches a timer reads the record as it was at the click', async () => {
  const o = await withButton();
  const id = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.notes) }), update(o.tasks, from('trigger', 'id'), { [o.notes]: say('running') })]);
  const timer = await o.button(id);
  for (let i = 0; i < 2; i += 1) { expect((await o.click('ed', o.task, timer)).status).toBe(200); await o.settled(); o.clock.ms += 5000; }
  expect(await o.column(o.log, o.entry)).toEqual([null, 'running']);
});
