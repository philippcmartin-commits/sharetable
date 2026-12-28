import { afterEach, expect, it } from 'vitest';
import type { MoveState } from '@sharetable/shared';
import { refused } from './office.ts';
import { list, maker, studio } from './secretStudio.ts';

let stop: (() => Promise<void>) | null = null;
afterEach(async () => { await stop?.(); stop = null; });

it('a restored snapshot has no secret, and one with the same name is not given to the scripts that came along', async () => {
  const s = await studio();
  const { o } = s;
  stop = () => o.running.stop();
  expect(await s.runs(), 'control').toEqual(['succeeded', null]);
  const finished = async (move: MoveState): Promise<MoveState> => { await o.running.parts.moving.settled(); return o.must('ada', 'GET', `/moves/${move.id}`); };
  const { snapshotId } = await finished(await o.must('ada', 'POST', `${o.inBase}/snapshots`, { name: 'Before' }));
  const { baseId } = await finished(await o.must('ada', 'POST', `${o.inBase}/snapshots/${snapshotId}/restore`, {}));
  const copy = `/bases/${baseId}`;
  expect((await o.must('ada', 'GET', `${copy}/secrets`)).secrets).toEqual([]);
  const { automations } = await o.must('ada', 'GET', `${copy}/automations`);
  const [{ id }] = automations;
  await o.must('ada', 'POST', `${copy}/secrets`, { name: 'KEY', value: 'of-ada-only', sharing: maker });
  const uses = () => o.db.prepare('SELECT count(*) AS n FROM secret_uses u JOIN automations a ON a.id = u.automation_id WHERE a.base_id = ?').get(String(baseId))?.['n'];
  expect(uses()).toBe(0);
  const publish = () => o.send('ada', 'POST', `${copy}/automations/${id}/publish`, { andSwitchOn: true });
  await refused(publish(), 'invalidValue', /may not use the secret “KEY” yet/);
  expect(uses()).toBe(0);
  const { revision } = await o.must('ada', 'GET', `${copy}/automations/${id}`);
  const [{ id: own }] = (await o.must('ada', 'GET', `${copy}/secrets`)).secrets;
  await o.must('ada', 'POST', `${copy}/secrets/${own}/allow`, { automations: [{ id, revision }] });
  expect((await publish()).status, 'control: once she allows it').toBe(200);
}, 20_000);

it('a secret of one base can be reached through no address of another one, also by whoever owns both', async () => {
  const s = await studio();
  const { o } = s;
  stop = () => o.running.stop();
  const second = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Second', timeZone: 'UTC' })).id;
  await o.must('ada', 'PUT', `/bases/${second}/access`, { principal: { type: 'user', id: s.ben }, scope: { level: 'base', id: second }, role: 'owner' });
  await o.signIn('ben');
  const there = `/bases/${second}/secrets/${s.secret}`;
  const { revision } = await o.read(s.id, 'ben');
  await refused(o.send('ben', 'PUT', `${there}/sharing`, { with: 'everybody' }), 'notFound');
  await refused(o.send('ben', 'POST', `${there}/allow`, { automations: [{ id: s.id, revision }] }), 'notFound');
  await refused(o.send('ben', 'POST', `${there}/stop`, { automationId: s.id }), 'notFound');
  await refused(o.send('ben', 'DELETE', there), 'notFound');
  // His own secret in the second base, for the automation of the first.
  const own = (await o.must('ben', 'POST', `/bases/${second}/secrets`, { name: 'KEY', value: 'another-value' })).id;
  await refused(o.send('ben', 'POST', `/bases/${second}/secrets/${own}/allow`, { automations: [{ id: s.id, revision }] }), 'notFound');
  expect(await list(o, 'ben')).toMatchObject([{ id: s.secret, sharedWith: 'maker' }]);
  expect(await s.runs()).toEqual(['succeeded', null]);
}, 20_000);
