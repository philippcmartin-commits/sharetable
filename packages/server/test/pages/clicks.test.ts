import { beforeEach, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { create as step, from } from '../automations/running.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
let automationId: Id<'automation'>;
let [house, hidden]: Id<'record'>[] = [];
beforeEach(async () => {
  o = await studio();
  automationId = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, [step(o.log, { [o.entry]: from('trigger', 'actingUser', 'name') })], 'Topsecret');
  [house, hidden] = [await o.add(o.tasks, { [o.name]: 'House' }), await o.add(o.tasks, { [o.name]: 'Hidden' })];
});
const config = (id = automationId) => list(source(o.tasks, [o.name], { filter: when(o.name, 'is', 'House') }), { buttons: [{ id: 'go', label: 'Go', automationId: id }] });
const click = (page: string, record = house, { who = 'guest', button = 'go' } = {}) => o.send(who, 'POST', `${o.at(page)}/buttons/${button}/${record}`);
const state = (page: string, run: string, who = 'guest') => o.send(who, 'GET', `${o.at(page)}/clicks/${run}`);

it('a reader who sees the record can click, and only they and only on this page hear how it went', async () => {
  const [page, other] = [await o.page(config()), await o.page(config())];
  const { status, body } = await click(page);
  expect(status).toBe(200);
  await refused(click(other), 'alreadyRunning');
  await o.settled();
  expect(await o.column(o.log, o.entry)).toEqual(['guest']);
  expect((await state(page, body.runId)).body).toEqual({ status: 'done' });
  await refused(state(page, body.runId, 'ada'), 'notFound');
  await refused(state(other, body.runId), 'notFound');
  // A click in the table is none on the page.
  const field = await o.field(o.tasks, 'Go', 'button', { label: 'Go', color: 'blue', automationId });
  o.clock.ms += 60_000;
  const own = await o.must('ada', 'POST', `${o.records(o.tasks)}/${house}/clicks`, { fieldId: field });
  await refused(state(page, own.runId, 'ada'), 'notFound');
  expect(JSON.stringify([body, await o.read(page)])).not.toContain('Topsecret');
});

it('a record that the page or a rule hides answers like one that never was', async () => {
  const page = await o.page(config());
  const never = await click(page, 'recAAAAAAAAAAAAAA');
  expect(never.code).toBe('notFound');
  const same = async () => { const { body } = await click(page, hidden); expect({ ...body.error, requestId: '' }).toEqual({ ...never.body.error, requestId: '' }); };
  await same();
  await o.recordRule('guest', o.tasks, when(o.name, 'is', 'Hidden'));
  await refused(click(page), 'notFound');
  await same();
  await o.settled();
  expect(await o.runs()).toEqual([]);
});

it('only a button of the published page', async () => {
  const page = await o.page(config());
  await refused(click(page, house, { button: 'stop' }), 'notFound', 'button does not exist');
  const { id } = await o.draft(config());
  for (const who of ['guest', 'ada']) await refused(click(id, house, { who }), 'notFound');
  await o.save(page, { ...config(), buttons: [] });
  expect((await click(page)).status).toBe(200);
  await o.settled();
  await o.publish(await o.readDraft(page));
  o.clock.ms += 60_000;
  await refused(click(page), 'notFound', 'button does not exist');
  await refused(click(await o.page(dashboard())), 'notFound');
});

it('says why it starts nothing, without a word about the automation', async () => {
  const page = await o.page(config());
  await o.must('ada', 'POST', `${o.all.replace('interfaces', 'automations')}/${automationId}/state`, { on: false });
  const { code, body } = await click(page);
  expect([code, JSON.stringify(body).includes('Topsecret')]).toEqual(['conflict', false]);
});

it('somebody whose role was taken away can neither click nor ask', async () => {
  const page = await o.page(config());
  const { body } = await click(page);
  await o.settled();
  o.db.prepare('DELETE FROM role_grants WHERE principal_id = ?').run(o.people.get('guest') ?? null);
  await refused(click(page), 'notFound');
  await refused(state(page, body.runId), 'notFound');
});
