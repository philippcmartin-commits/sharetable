import { afterEach, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { chosen, code, group, list, studio } from './secretStudio.ts';
import { script } from '../automations/running.ts';

let stop: (() => Promise<void>) | null = null;
afterEach(async () => { await stop?.(); stop = null; });

/** Ben owns the base, so he can share with groups. Mia manages users and is an Editor of the base, but may neither build automations nor write scripts there. */
async function withManager() {
  const s = await studio(undefined, 'owner');
  const { o } = s;
  stop = () => o.running.stop();
  const mia = await o.person('mia', 'editor');
  await o.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: mia }, permission: 'users.manage' });
  await o.signIn('mia');
  const crew = await group(o);
  const join = (userId: Id<'user'>) => o.send('mia', 'PATCH', `/groups/${crew}`, { add: [userId] });
  const using = { name: 'Of Dora', draft: s.draft(script(code, { secretNames: ['KEY'] })) };
  return { ...s, mia, crew, join, using };
}

it('control: whom the secret is not shared with adds nobody to the group that has it', async () => {
  const s = await withManager();
  expect((await s.share(chosen([], [s.crew]))).status).toBe(200);
  expect((await s.join(s.dora)).status).not.toBe(200);
});

it('somebody in the list who may not write scripts gives nobody the use of the secret through the group', async () => {
  const s = await withManager();
  expect((await s.share(chosen([s.mia], [s.crew]))).status).toBe(200);
  // Mia can't use it herself: she doesn't even see the list of secrets.
  expect((await s.o.send('mia', 'GET', `${s.o.inBase}/secrets`)).status).not.toBe(200);
  expect((await s.o.send('dora', 'POST', s.o.all, s.using)).status).not.toBe(200);

  const joined = await s.join(s.dora);
  await s.o.signIn('dora');
  const after = await s.o.send('dora', 'POST', s.o.all, s.using);
  expect([joined.status, after.status, (await list(s.o, 'dora')).length], 'Mia added Dora, who now uses KEY').not.toEqual([200, 200, 1]);
}, 20_000);

it('the same through an invitation into the group', async () => {
  const s = await withManager();
  expect((await s.share(chosen([], [s.crew]))).status).toBe(200);
  const invite = () => s.o.send('mia', 'POST', '/users/invites', { email: 'new@example.com', groupIds: [s.crew] });
  expect((await invite()).status, 'control').not.toBe(200);
  expect((await s.share(chosen([s.mia], [s.crew]))).status).toBe(200);
  expect((await invite()).status).not.toBe(200);
}, 20_000);

it('nor does the maker who may not write scripts any more', async () => {
  const s = await withManager();
  const { o } = s;
  await o.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: s.ben }, permission: 'users.manage' });
  await o.signIn('ben');
  expect((await s.share(chosen([], [s.crew]))).status).toBe(200);
  const join = (userId: Id<'user'>) => o.send('ben', 'PATCH', `/groups/${s.crew}`, { add: [userId] });
  expect((await join(s.cleo)).status, 'control: as an Owner he uses it himself').toBe(200);
  // From Owner to Editor, and what he was given separately goes too.
  const { permissions } = await o.must('ada', 'GET', `${o.inBase}/access`);
  const right = permissions.find((one: { principal: { id: string }; permission: string }) => one.principal.id === s.ben && one.permission === 'script.edit');
  await o.must('ada', 'DELETE', `${o.inBase}/permissions/${right.id}`);
  await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'user', id: s.ben }, scope: { level: 'base', id: o.base }, role: 'editor' });
  await o.signIn('ben');
  expect((await join(s.dora)).status).toBe(403);
}, 20_000);

it('the right to scripts in one base says nothing about a secret of another one', async () => {
  const s = await withManager();
  const { o } = s;
  const second = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Second', timeZone: 'UTC' })).id;
  const scope = { level: 'base', id: second };
  await o.must('ada', 'PUT', `/bases/${second}/access`, { principal: { type: 'user', id: s.mia }, scope, role: 'editor' });
  await o.must('ada', 'PUT', `/bases/${second}/permissions`, { principal: { type: 'user', id: s.mia }, scope, permission: 'script.edit' });
  await o.must('ada', 'PUT', `/bases/${second}/access`, { principal: { type: 'group', id: s.crew }, scope, role: 'viewer' });
  await o.signIn('mia');
  await o.must('ada', 'POST', `/bases/${second}/secrets`, { name: 'KEY', value: 'other-chars', sharing: chosen([s.mia], [s.crew]) });
  expect((await s.join(s.cleo)).status, 'control: she could use this one').toBe(200);
  expect((await s.share(chosen([s.mia], [s.crew]))).status).toBe(200);
  expect((await s.join(s.dora)).status).toBe(403);
}, 20_000);
