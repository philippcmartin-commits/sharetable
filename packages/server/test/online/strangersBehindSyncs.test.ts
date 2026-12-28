import { randomUUID } from 'node:crypto';
import type { AutomationView, Cause, CreatedSync, Id, Step } from '@sharetable/shared';
import { newId } from '@sharetable/shared';
import { beforeAll, expect, it } from 'vitest';
import { isByStranger } from '../../src/data/automations/sent.ts';
import { askAgain } from '../../src/data/syncs/making.ts';
import { PASSWORD } from '../accounts/world.ts';
import { ask } from '../forms/house.ts';
import { house } from '../syncs/house.ts';
import type { House } from '../syncs/house.ts';

/** An answer to a form by a stranger goes through an automation, a sync, another automation and another sync. Whatever comes of it is known as theirs, and names nobody. */
const NONE = { title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false };
let h: House;
let third: Id<'base'>;
let [first, second]: CreatedSync[] = [];
let secret: string;
const settled = async () => { for (let last = -1, now = 0; last !== now;) { last = now; await h.settled(); now = Number(h.work.db.prepare('SELECT max(seq) AS seq FROM events').get()?.['seq']); } };
const post = async (path: string, body: object) => (await fetch(`${h.work.running.url}/api/v1${path}`, { method: 'POST', headers: { origin: h.work.running.url, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<any>;
const causesSince = (seq: number) => h.work.db.prepare('SELECT base_id, cause FROM events WHERE seq > ? ORDER BY seq').all(seq).map((row) => ({ base: row['base_id'], cause: JSON.parse(String(row['cause'])) as Cause }));
const newest = () => Number(h.work.db.prepare('SELECT coalesce(max(seq), 0) AS seq FROM events').get()?.['seq']);
const answer = async (name: string) => {
  const { startedAt } = await post('/forms/open', { secret });
  h.work.clock.ms += 20_000;
  await post('/forms/send', { secret, startedAt, key: randomUUID(), trap: '', values: { [h.work.name]: name } });
};
const writes = async (base: string, tableId: Id<'table'>, field: Id<'field'>, value: string) => {
  const steps: Step[] = [{ id: newId('step'), description: '', type: 'updateRecord', tableId, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [field]: { k: 'value', value } } } as Step];
  const { id }: AutomationView = await h.work.must('ada', 'POST', `/bases/${base}/automations`, { name: value, draft: { trigger: { type: 'recordCreated', tableId }, steps } });
  await h.work.must('ada', 'POST', `/bases/${base}/automations/${id}/publish`, { andSwitchOn: true });
};

beforeAll(async () => {
  h = await house();
  const { work, clients } = h;
  third = (await work.must('ada', 'POST', `/workspaces/${work.workspaceId}/bases`, { name: 'Third', timeZone: 'UTC' })).id;
  first = await work.must('ada', 'POST', h.syncsOf(clients), { sourceTableId: work.tasks, fields: [{ fieldId: work.name }, { fieldId: work.notes }] }) as CreatedSync;
  await settled();
  const seen = h.copyOf(first);
  const more = await h.field(clients, first.tableId, { name: 'More', type: 'text', options: {} });
  second = await work.must('ada', 'POST', h.syncsOf(third), { sourceTableId: first.tableId, fields: [{ fieldId: seen.of(work.name) }, { fieldId: more }] }) as CreatedSync;
  await settled();
  await writes(work.base, work.tasks, work.notes, 'seen');
  await writes(clients, first.tableId, more, 'more');
  const form = await work.must('ada', 'POST', `${work.inBase}/tables/${work.tasks}/views`, { name: 'Form', config: { type: 'form', ...NONE, fields: [ask(work.name)] } });
  await work.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  ({ secret } = await work.must('ada', 'POST', `${work.inBase}/forms/${form.id}/links`, { name: 'Fair' }));
}, 30_000);

it('through automations and syncs in turn, also when the runs between are forgotten', async () => {
  const from = newest();
  await answer('Hello');
  await settled();
  const all = causesSince(from);
  expect(new Set(all.map(({ base }) => base))).toEqual(new Set([h.work.base, h.clients, third]));
  expect(all.map(({ cause }) => isByStranger(h.work.db, cause))).toEqual(all.map(() => true));
  expect(all.map(({ cause }) => cause.userId)).toEqual(all.map(() => null));
  h.work.db.exec('PRAGMA foreign_keys = OFF; DELETE FROM runs; PRAGMA foreign_keys = ON');
  expect(all.map(({ cause }) => isByStranger(h.work.db, cause))).toEqual(all.map(() => true));
});
it('also when the sync compares everything instead of reading what happened', async () => {
  const from = newest();
  await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${first!.id}/pause`);
  await answer('Again');
  await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${first!.id}/resume`);
  askAgain(h.work.db, second!.id);
  await settled();
  const there = causesSince(from).filter(({ base }) => base !== h.work.base);
  expect(there.length).toBeGreaterThan(1);
  expect(there.map(({ cause }) => isByStranger(h.work.db, cause))).toEqual(there.map(() => true));
});
it('and what a person does to the same record later is theirs', async () => {
  const from = newest();
  const [row] = await h.rows(h.work.base, h.work.tasks);
  await h.work.change(row!.id, { [h.work.name]: 'Mine' });
  await settled();
  const all = causesSince(from);
  expect(all).toHaveLength(3);
  expect(all.map(({ cause }) => isByStranger(h.work.db, cause))).toEqual([false, false, false]);
});
