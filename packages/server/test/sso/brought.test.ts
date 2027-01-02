import { describe, expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import type { Member } from './invented.ts';
import { EVE, browser, must, site, whoIs } from './site.ts';
import type { Browser, Site } from './site.ts';

const RULES = { byAddress: true, domains: ['example.com'], makesAccounts: true };
/** A site with an interface, and Bob, who manages people and owns the base. */
async function portal(more: object = {}) {
  const s = await site({ ...RULES, ...more });
  const workspace = (await must(s.ada, 'POST', '/workspaces', { name: 'Studio' })).id;
  const base = (await must(s.ada, 'POST', `/workspaces/${workspace}/bases`, { name: 'Work', timeZone: 'UTC' })).id;
  const { id } = await must(s.ada, 'POST', `/bases/${base}/interfaces`, { name: 'Portal', description: '', picture: { icon: 'clipboard', color: 'purple' } });
  const bob = await s.person('Bob', { grants: ['users.manage'] });
  await must(s.ada, 'PUT', `/bases/${base}/access`, { principal: { type: 'user', id: bob.id }, scope: { level: 'base', id: base }, role: 'owner' });
  await must(bob.who, 'POST', '/session', { email: 'bob@example.com', password: PASSWORD });
  await must(bob.who, 'POST', '/session/confirm', { password: PASSWORD });
  const share = async (body: object, who: Browser = bob.who): Promise<string> => (await must(who, 'POST', `/bases/${base}/interfaces/${id}/sharing`, { to: { email: 'eve@example.com' }, role: 'commenter', open: [], ...body })).invite.secret;
  return { ...s, base, portal: id as string, bob, share, client: { role: 'viewer', client: { group: { name: 'Acme' }, limits: [] } } };
}
type Portal = Awaited<ReturnType<typeof portal>>;
/** What Eve has: her role on the interface, her groups, and whether the invite is used up. */
const has = ({ db }: Site | Portal) => ({
  roles: db.prepare("SELECT role FROM role_grants WHERE principal_id = (SELECT id FROM users WHERE email = 'eve@example.com')").all().map((row) => row['role']),
  groups: db.prepare("SELECT g.name FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = (SELECT id FROM users WHERE email = 'eve@example.com')").all().map((row) => row['name']),
  used: db.prepare('SELECT used_at IS NOT NULL AS used FROM account_links').all().map((row) => row['used'] === 1),
});
const NOTHING = { roles: [], groups: [], used: [false] };
const enter = async (s: Site, member: Member = EVE) => { const who = browser(s.url); const reply = await s.finish(who, member); return { who, reply }; };

describe('an account that signing in makes while an invite waits', () => {
  it('has the role of the invite at once, and the invite is used up', async () => {
    const s = await portal();
    const secret = await s.share({});
    const { who, reply } = await enter(s);
    expect([reply.status, await whoIs(who)]).toEqual([200, 'eve@example.com']);
    expect(has(s)).toEqual({ roles: ['commenter'], groups: [], used: [true] });
    expect((await who.send('GET', `/bases/${s.base}/interfaces`)).body.interfaces).toMatchObject([{ name: 'Portal' }]);
    expect(s.audit('acceptInvite')).toMatchObject([{ result: 'done', provider: 'Company', invitedBy: s.bob.id, interfaceId: s.portal, role: 'commenter' }]);
    expect(s.audit('signIn')[0]).toMatchObject({ result: 'done', newAccount: true });
    expect((await browser(s.url).send('POST', '/invites/look', { secret })).status).toBe(404);
  });
  it('is in the group of the client, or in the groups of an ordinary invite', async () => {
    const s = await portal();
    await s.share(s.client);
    await enter(s);
    expect(has(s)).toEqual({ roles: [], groups: ['Acme'], used: [true] });
    const other = await site(RULES);
    const { id } = await must(other.ada, 'POST', '/groups', { name: 'Design' });
    await must(other.ada, 'POST', '/users/invites', { email: 'eve@example.com', groupIds: [id] });
    await enter(other);
    expect(has(other)).toEqual({ roles: [], groups: ['Design'], used: [true] });
  });
  it('is made without anything if the inviter may not give it any more, or the time is over', async () => {
    const lost: ((s: Portal) => Promise<unknown> | void)[] = [
      (s) => must(s.ada, 'PATCH', `/users/${s.bob.id}`, { suspended: true }),
      (s) => { s.db.prepare("DELETE FROM role_grants WHERE principal_id = ?").run(s.bob.id); },
      (s) => { s.db.prepare("DELETE FROM separate_grants WHERE principal_id = ?").run(s.bob.id); },
      (s) => must(s.ada, 'DELETE', `/bases/${s.base}/interfaces/${s.portal}`),
      (s) => { s.db.exec("UPDATE account_links SET expires_at = '2020-01-01T00:00:00.000Z'"); },
    ];
    for (const happens of lost) {
      const s = await portal();
      await s.share({});
      await happens(s);
      const { who } = await enter(s);
      expect(await whoIs(who)).toBe('eve@example.com');
      expect(has(s)).toMatchObject({ roles: [], groups: [] });
      expect(has(s).used).not.toContain(true);
    }
  });
  it('is not made at all if the invite fails half way', async () => {
    const s = await portal();
    await s.share({});
    s.db.exec("CREATE TRIGGER broken BEFORE INSERT ON role_grants BEGIN SELECT RAISE(ABORT, 'broken'); END");
    expect((await enter(s)).reply.status).toBe(500);
    expect(s.db.prepare("SELECT id FROM users WHERE email = 'eve@example.com'").all()).toEqual([]);
    expect(has(s).used).toEqual([false]);
  });
  it('gets nothing of an invite for another address', async () => {
    const s = await portal();
    await s.share({ to: { email: 'eve.other@example.com' } });
    await enter(s);
    expect(has(s)).toEqual(NOTHING);
  });
});

describe('an address that only the admin trusts, and the provider does not confirm', () => {
  const unproven = { ...EVE, email_verified: false };
  it('makes an account, but leaves the invite open. Its link works for this account, through the provider', async () => {
    const s = await portal({ confirmsAddresses: true });
    const secret = await s.share({});
    const { who } = await enter(s, unproven);
    expect([await whoIs(who), has(s)]).toEqual(['eve@example.com', NOTHING]);
    expect((await browser(s.url).send('POST', '/invites/look', { secret })).body).toEqual({ email: 'eve@example.com', to: 'Portal', hasAccount: true, name: null });
    const again = browser(s.url);
    const reply = await s.finish(again, unproven, '/invites/accept-with-provider', { providerId: s.providerId, secret, name: 'Eve' });
    expect([reply.status, reply.body.did, await whoIs(again)]).toEqual([200, 'invite', 'eve@example.com']);
    expect(has(s)).toEqual({ roles: ['commenter'], groups: [], used: [true] });
    expect(s.audit('takeInvite')).toMatchObject([{ result: 'done', provider: 'Company', invitedBy: s.bob.id }]);
    // Whoever was signed in before reads on only after signing in anew, as with every group that somebody joins.
    expect(await whoIs(who)).toBe('nobody');
  });
  it('or with the session that is there', async () => {
    const s = await portal({ confirmsAddresses: true });
    const secret = await s.share(s.client);
    const { who } = await enter(s, unproven);
    expect((await who.send('POST', '/invites/take', { secret })).status).toBe(200);
    expect(has(s)).toEqual({ roles: [], groups: ['Acme'], used: [true] });
    expect((await who.send('POST', '/invites/take', { secret })).status).toBe(404);
  });
});

describe('an account that was set up for somebody', () => {
  it('opens with a provider that confirms the address, also without the link, which is over then', async () => {
    const s = await portal();
    const secret = await s.share({ ...s.client, to: { email: EVE.email, name: 'Eve Stone' } });
    const id = s.db.prepare("SELECT id FROM users WHERE email = 'eve@example.com'").get()?.['id'];
    const { secret: reset } = await must(s.ada, 'POST', `/users/${id}/reset`, { byMail: false });
    const { who } = await enter(s);
    expect(await whoIs(who)).toBe('eve@example.com');
    expect(has(s)).toMatchObject({ roles: [], groups: ['Acme'] });
    expect((await browser(s.url).send('POST', '/password/reset', { secret: reset, password: 'another long password' })).status).toBe(404);
    expect((await browser(s.url).send('POST', '/invites/look', { secret })).status).toBe(404);
  });
  it('opens with its link and any provider, like an ordinary invite, also if that gives no account by an address', async () => {
    const s = await portal({ byAddress: false, domains: [], makesAccounts: false });
    const secret = await s.share({ ...s.client, to: { email: EVE.email, name: 'Eve Stone' } });
    const who = browser(s.url);
    const reply = await s.finish(who, { sub: 'eve-private', email: 'eve@elsewhere.example', email_verified: false }, '/invites/accept-with-provider', { providerId: s.providerId, secret, name: 'Eve S.' });
    expect([reply.status, await whoIs(who), has(s)]).toEqual([200, 'eve@example.com', { roles: [], groups: ['Acme'], used: [true] }]);
    expect(s.db.prepare("SELECT name FROM users WHERE email = 'eve@example.com'").get()?.['name']).toBe('Eve S.');
    expect(s.audit('acceptInvite')).toMatchObject([{ result: 'done', wasSetUp: true }]);
  });
  it('keeps its link dead when the provider that opened it is gone', async () => {
    const s = await portal();
    const secret = await s.share({ to: { email: EVE.email, name: 'Eve Stone' } });
    await enter(s);
    s.db.exec('DELETE FROM sso_ties');
    expect((await browser(s.url).send('POST', '/invites/look', { secret })).status).toBe(404);
  });
  it('stays closed to a provider that doesn’t confirm it', async () => {
    const s = await portal();
    await s.share({ to: { email: EVE.email, name: 'Eve Stone' } });
    const reply = await s.finish(browser(s.url), { ...EVE, email_verified: false });
    expect(reply.status).not.toBe(200);
  });
});

describe('the link of an invite, with a provider, once the address has an account', () => {
  const take = (s: Portal, secret: string, member: Member) => { const who = browser(s.url); return s.finish(who, member, '/invites/accept-with-provider', { providerId: s.providerId, secret, name: 'X' }); };
  it('lets nobody else in, and is not used up by them', async () => {
    const s = await portal();
    const secret = await s.share({});
    await s.person('Eve', { tied: EVE.sub });
    await s.person('Carl', { tied: 'number-of-carl' });
    for (const member of [{ sub: 'number-of-carl', email: 'carl@example.com', email_verified: true }, { sub: 'stranger', email: 'new@example.com', email_verified: true }, { sub: 'stranger', email: 'eve@elsewhere.example', email_verified: true }]) {
      expect((await take(s, secret, member)).code, member.email).toBe('notSignedIn');
    }
    expect([has(s), s.audit('takeInvite')]).toEqual([NOTHING, []]);
    expect((await take(s, secret, EVE)).status).toBe(200);
    expect(has(s).roles).toEqual(['commenter']);
  });
  it('asks for the second factor of the account first', async () => {
    const s = await portal();
    const secret = await s.share({});
    const { id } = await s.person('Eve', { tied: EVE.sub });
    s.db.prepare("UPDATE users SET totp_secret_encrypted = 'v1.a.b.c' WHERE id = ?").run(id);
    expect((await take(s, secret, EVE)).code).toBe('secondFactorNeeded');
    expect(has(s)).toEqual(NOTHING);
  });
  it('does not open a suspended account, and connects nothing', async () => {
    const s = await portal();
    const secret = await s.share({});
    const { id } = await s.person('Eve');
    s.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(id);
    expect((await browser(s.url).send('POST', '/invites/accept-with-provider', { providerId: s.providerId, secret, name: 'X' })).status).toBe(404);
    expect([has(s), s.ties()]).toEqual([NOTHING, []]);
  });
  it('keeps the invite when it does not fit any more, and says so', async () => {
    const s = await portal();
    const secret = await s.share({});
    const { id } = await s.person('Eve', { tied: EVE.sub });
    await must(s.ada, 'PUT', `/bases/${s.base}/access`, { principal: { type: 'user', id }, scope: { level: 'interface', id: s.portal }, role: 'editor' });
    const reply = await take(s, secret, EVE);
    expect([reply.status, reply.body.error?.message]).toEqual([409, expect.stringMatching(/another role/)]);
    expect(has(s)).toEqual({ roles: ['editor'], groups: [], used: [false] });
    expect(s.audit('acceptInvite')).toMatchObject([{ result: 'failed', reason: 'invite' }]);
  });
});
