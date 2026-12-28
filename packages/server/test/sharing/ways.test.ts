import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { APP, linkOffice, secretIn } from '../mail/linkOffice.ts';
import { source } from '../pages/studio.ts';
import { EVE, browser, must, site } from '../sso/site.ts';

type Must = (method: string, path: string, body?: unknown) => Promise<any>;
/** A base with a published page of an interface, made by whoever `ask` is. */
async function portalIn(ask: Must, baseId: string, tableId: string, fieldId: string): Promise<string> {
  const { id } = await ask('POST', `/bases/${baseId}/interfaces`, { name: 'Client portal', description: '' });
  const page = { type: 'list', source: source(tableId as never, [fieldId as never]), layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [] };
  const draft = await ask('POST', `/bases/${baseId}/interfaces/${id}/pages`, { name: 'Projects', draft: page });
  await ask('POST', `/bases/${baseId}/interfaces/${id}/pages/${draft.id}/publish`, { ifRevision: draft.revision });
  return id;
}

it('by mail it says the name of the interface and nothing of the installation, and again when it is sent again', async () => {
  const o = await linkOffice();
  const ask: Must = (method, path, body) => o.must(o.ada, method, path, body);
  const portal = await portalIn(ask, o.baseId, o.tableId, o.fields.name);
  const sharing = `/bases/${o.baseId}/interfaces/${portal}/sharing`;
  const { invite } = await ask('POST', sharing, { to: { email: 'eve@example.com' }, role: 'viewer', byMail: true });
  await expect.poll(() => o.fake.taken.length).toBe(1);
  expect(o.last()).toMatchObject({ to: 'eve@example.com', subject: 'Ada invites you to “Client portal”' });
  expect(o.last()?.text).toContain('Ada invites you to “Client portal”. Create your account here:');
  expect(o.last()?.text).not.toMatch(/Work|Studio/);
  const { inviting } = await ask('GET', sharing);
  expect([typeof invite.secret, inviting.canMail, inviting.invites.length]).toEqual(['string', true, 1]);
  await ask('POST', `/users/invites/${inviting.invites[0].id}/send`, { byMail: true });
  await expect.poll(() => o.fake.taken.length).toBe(2);
  expect(o.last()?.subject).toBe('Ada invites you to “Client portal”');
  const eve = o.stranger();
  expect((await eve.send('POST', '/invites/accept', { secret: secretIn(o.last(), 'invite'), name: 'Eve', password: PASSWORD })).status).toBe(200);
  expect((await eve.send('GET', `/bases/${o.baseId}/interfaces`)).body.interfaces).toMatchObject([{ id: portal, permissions: expect.arrayContaining(['record.read']) }]);
});
it('a mail that waits is not sent once the invite is dead', async () => {
  const o = await linkOffice();
  const ask: Must = (method, path, body) => o.must(o.ada, method, path, body);
  const portal = await portalIn(ask, o.baseId, o.tableId, o.fields.name);
  await o.turnOn({ appAddress: APP, port: 9 });
  await ask('POST', `/bases/${o.baseId}/interfaces/${portal}/sharing`, { to: { email: 'eve@example.com' }, role: 'viewer', byMail: true });
  await o.round();
  await ask('DELETE', `/bases/${o.baseId}/interfaces/${portal}`);
  await o.turnOn({ appAddress: APP });
  o.pass(24 * 3_600_000);
  await o.round();
  expect(o.fake.taken).toEqual([]);
});
it('with a provider for sign-in it brings the same role', async () => {
  const s = await site();
  const ask: Must = (method, path, body) => must(s.ada, method, path, body);
  const { id: workspaceId } = await ask('POST', '/workspaces', { name: 'Studio' });
  const { id: baseId } = await ask('POST', `/workspaces/${workspaceId}/bases`, { name: 'Work', timeZone: 'UTC' });
  const table = await ask('POST', `/bases/${baseId}/tables`, { name: 'Tasks', fields: [{ name: 'Name', type: 'text', options: {} }] });
  const portal = await portalIn(ask, baseId, table.id, table.fieldIds[0]);
  const { invite } = await ask('POST', `/bases/${baseId}/interfaces/${portal}/sharing`, { to: { email: 'new@example.com' }, role: 'commenter' });
  const who = browser(s.url);
  expect((await s.finish(who, EVE, '/invites/accept-with-provider', { providerId: s.providerId, secret: invite.secret, name: 'Eve' })).body.did).toBe('invite');
  const { body } = await who.send('GET', `/bases/${baseId}/interfaces`);
  expect(body.interfaces).toMatchObject([{ id: portal, permissions: expect.arrayContaining(['comment.create']) }]);
});
