import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { fakeServer } from '../mail/fakeServer.ts';
import { APP, linkOffice, secretIn } from '../mail/linkOffice.ts';
import type { FakeOptions } from '../mail/fakeServer.ts';

const NEW = 'taken-over-Horse-91';
/** Ben gets one right for the installation, signs in again and enters a mail server of his own. */
async function withOwnServer(permission: 'settings.manage' | 'users.manage', answers?: FakeOptions) {
  const o = await linkOffice();
  await o.must(o.ada, 'PUT', '/installation-permissions', { principal: { type: 'user', id: o.benId }, permission });
  expect((await o.ben.send('POST', '/session', { email: 'ben@example.com', password: PASSWORD })).status).toBe(200);
  const own = await fakeServer(answers);
  const entered = await o.ben.send('PUT', '/mail-server', { ...o.server, port: own.port, appAddress: APP });
  return { o, own, entered };
}

describe('somebody who manages the settings and no accounts', () => {
  it('can’t open the account of an ordinary person through a mail server of their own', async () => {
    const { o, own } = await withOwnServer('settings.manage');
    await o.person('Kim');
    // The way through the accounts is closed to him.
    const kim = o.accounts.data.users.byEmail('kim@example.com')?.id as Id<'user'>;
    expect((await o.ben.send('POST', `/users/${kim}/reset`, { byMail: false })).status).toBeGreaterThanOrEqual(400);
    await o.forget('kim@example.com');
    const mail = own.taken.find(({ to }) => to === 'kim@example.com');
    const taken = mail ? await o.setPassword(secretIn(mail, 'reset'), NEW) : null;
    expect([taken?.status ?? 'no mail', (await o.stranger().send('POST', '/session', { email: 'kim@example.com', password: NEW })).status]).not.toEqual([200, 200]);
  });
  it('can’t accept an invite that was meant for somebody else', async () => {
    const { o, own } = await withOwnServer('settings.manage');
    await o.must(o.ada, 'POST', '/users/invites', { email: 'lee@example.com', byMail: true });
    await o.after();
    const mail = own.taken.find(({ to }) => to === 'lee@example.com');
    const joined = mail ? await o.stranger().send('POST', '/invites/accept', { secret: secretIn(mail, 'invite'), name: 'Not Lee', password: NEW }) : null;
    expect(joined?.status ?? 'no mail').not.toBe(200);
  });
  it('gets no link for an Owner or an admin', async () => {
    const { o, own } = await withOwnServer('settings.manage');
    await o.forget('ada@example.com');
    expect(own.taken.every(({ text }) => !text.includes('#'))).toBe(true);
    expect((await o.stranger().send('POST', '/session', { email: 'ben@example.com', password: PASSWORD })).status).toBe(200);
  });
});
it('whoever manages the settings alone can still change how mails look', async () => {
  const o = await linkOffice();
  await o.must(o.ada, 'PUT', '/installation-permissions', { principal: { type: 'user', id: o.benId }, permission: 'settings.manage' });
  expect((await o.ben.send('POST', '/session', { email: 'ben@example.com', password: PASSWORD })).status).toBe(200);
  const now = (await o.must(o.ada, 'GET', '/mail-server')).server;
  const { hasPassword: _, ...same } = now;
  expect((await o.ben.send('PUT', '/mail-server', { ...same, allowText: !same.allowText })).status).toBe(200);
  for (const other of [{ host: 'mail.example.net', encryption: 'tls' }, { port: same.port + 1 }, { appAddress: 'https://other.example.com' }]) expect((await o.ben.send('PUT', '/mail-server', { ...same, ...other })).code).toBe('notAllowed');
});
it('managing accounts is no right to enter a mail server', async () => {
  const { entered } = await withOwnServer('users.manage');
  expect(entered.code).toBe('notAllowed');
});
