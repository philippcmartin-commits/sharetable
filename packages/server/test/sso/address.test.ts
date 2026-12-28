import { newId } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import type { Member } from './invented.ts';
import { ADA, BOB, EVE, browser, must, site, whoIs } from './site.ts';
import type { Site } from './site.ts';

const RULES = { byAddress: true, domains: ['example.com', 'example.org'] };
/** Who is signed in afterwards, and why nobody is. */
async function outcome(s: Site, member: Member): Promise<string> {
  const who = browser(s.url);
  const { status, body } = await s.finish(who, member);
  return status === 200 ? whoIs(who) : `${body.error.code}: ${String((s.audit('signIn')[0] as any).reason)}`;
}

describe('an account that is found by its address', () => {
  it('is connected at the first sign-in, and from then on the number counts', async () => {
    const s = await site(RULES);
    const { id } = await s.person('Eve');
    expect(await outcome(s, { ...EVE, email: 'EVE@Example.com' })).toBe('eve@example.com');
    expect(s.ties()).toEqual([{ subject: EVE.sub, user_id: id, via: 'address' }]);
    expect(await outcome(s, { ...EVE, email: 'married@elsewhere.example', email_verified: false })).toBe('eve@example.com');
    // The provider has given the address to somebody else.
    expect(await outcome(s, { ...EVE, sub: 'number-of-a-new-eve' })).toBe('notSignedIn: addressOfAnother');
    expect(s.ties()).toHaveLength(1);
  });
  it('is never found if an admin did not switch it on', async () => {
    const s = await site();
    await s.person('Eve');
    expect(await outcome(s, EVE)).toBe('notSignedIn: notConnected');
  });
  it('needs a confirmed address, as a truth value', async () => {
    const s = await site(RULES);
    await s.person('Eve');
    for (const lie of ['true', 1, false, undefined, null, {}]) expect(await outcome(s, { ...EVE, email_verified: lie })).toBe('notSignedIn: addressNotConfirmed');
    expect(await outcome(s, { ...EVE, email: undefined })).toBe('notSignedIn: addressNotConfirmed');
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, s.inputFor(s.other, { ...RULES, confirmsAddresses: true }));
    expect(await outcome(s, { ...EVE, email_verified: undefined })).toBe('eve@example.com');
  });
  it('is only looked for in the domains that were named, and sign by sign', async () => {
    const s = await site({ ...RULES, makesAccounts: true });
    await s.person('Kim');
    const wrong = ['kim@sub.example.com', 'kim@example.com.evil.example', 'kim@evil-example.com', 'kim@evil.example', 'kim@example.com@evil.example', 'kim', 'kim@example.com ', ' kim@example.com', 'kim@example.com\n'];
    for (const [i, email] of wrong.entries()) expect(await outcome(s, { sub: `number-${i}`, email, email_verified: true }), email).toMatch(/^notSignedIn: (otherDomain|addressNotConfirmed)$/);
    // With the sign for Kelvin, which becomes an ordinary "k" in small letters.
    expect(await outcome(s, { sub: 'k', email: '\u212Aim@example.com', email_verified: true })).toBe('notSignedIn: addressNotConfirmed');
    expect(s.ties()).toEqual([]);
  });
  it('is never that of somebody who could do great harm', async () => {
    const s = await site({ ...RULES, makesAccounts: true });
    const [workspace, group, role] = [(await must(s.ada, 'POST', '/workspaces', { name: 'Studio' })).id, (await must(s.ada, 'POST', '/groups', { name: 'Heads' })).id, (await must(s.ada, 'POST', '/roles', { name: 'Doorkeeper', rank: 30, permissions: ['record.read', 'access.manage'] })).id];
    const base = (await must(s.ada, 'POST', `/workspaces/${workspace}/bases`, { name: 'Work', timeZone: 'UTC' })).id;
    const people = await Promise.all([s.person('Users', { grants: ['users.manage'] }), s.person('Settings', { grants: ['settings.manage'] }), s.person('Owner'), s.person('Member'), s.person('Keeper'), s.person('Editor')]);
    const [,, owner, member, keeper, editor] = people.map(({ id }) => id);
    const give = (who: string, level: string, scope: string, as: string) => s.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, ?, ?, ?, ?, ?, 't')")
      .run(newId('grant'), who.startsWith('grp') ? 'group' : 'user', who, level, scope, as);
    give(owner ?? '', 'base', base, 'owner');
    give(group, 'workspace', workspace, 'owner');
    give(keeper ?? '', 'base', base, role);
    give(editor ?? '', 'base', base, 'creator');
    await must(s.ada, 'PATCH', `/groups/${group}`, { userIds: [member] });
    for (const name of ['ada', 'users', 'settings', 'owner', 'member', 'keeper']) expect(await outcome(s, { sub: name, email: `${name}@example.com`, email_verified: true }), name).toBe('notSignedIn: hasToConnect');
    expect(await outcome(s, { sub: 'editor', email: 'editor@example.com', email_verified: true })).toBe('editor@example.com');
  });
  it('stays closed when it is suspended or was removed', async () => {
    const s = await site({ ...RULES, makesAccounts: true });
    const [{ id: eve }, { id: bob }] = [await s.person('Eve'), await s.person('Bob')];
    await must(s.ada, 'PATCH', `/users/${eve}`, { suspended: true });
    await must(s.ada, 'DELETE', `/users/${bob}`);
    expect(await outcome(s, EVE)).toBe('notSignedIn: suspended');
    expect(await outcome(s, BOB)).toBe('notSignedIn: removed');
  });
  it('is only connected once the code of its second factor was right', async () => {
    const s = await site(RULES);
    const { id } = await s.person('Eve');
    s.db.prepare("UPDATE users SET totp_secret_encrypted = 'v1.a.b.c' WHERE id = ?").run(id);
    const who = browser(s.url);
    expect((await s.finish(who, EVE)).code).toBe('secondFactorNeeded');
    expect(s.ties()).toEqual([]);
  });
});

describe('a new account', () => {
  it('is made once, without a password and without rights', async () => {
    const s = await site({ ...RULES, makesAccounts: true });
    const both = [browser(s.url), browser(s.url)];
    expect((await Promise.all(both.map((who) => s.finish(who, EVE)))).map(({ body }) => body.did)).toEqual(['signIn', 'signIn']);
    expect(s.db.prepare("SELECT name, password_hash FROM users WHERE email = 'eve@example.com'").all().map((row) => ({ ...row }))).toEqual([{ name: 'Eve', password_hash: '' }]);
    const [who] = both;
    expect(await must(who!, 'GET', '/workspaces')).toEqual({ workspaces: [] });
    expect((await who!.send('GET', '/session')).body).toMatchObject({ canManageUsers: false, canManageSettings: false });
    expect(s.audit('signIn').map(({ newAccount }: any) => newAccount)).toEqual([undefined, true]);
    // No password opens it, also not an empty one.
    for (const password of ['x', '            ']) expect((await browser(s.url).send('POST', '/session', { email: 'eve@example.com', password })).code).toBe('notSignedIn');
  });
  it('is only made if that is switched on, and the provider is only asked for the name then', async () => {
    const s = await site(RULES);
    expect(await outcome(s, EVE)).toBe('notSignedIn: notConnected');
    const scope = async () => new URL((await must(browser(s.url), 'POST', '/sso/sign-in', { providerId: s.providerId })).address).searchParams.get('scope');
    expect(await scope()).toBe('openid email');
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, s.inputFor(s.other, { ...RULES, makesAccounts: true }));
    expect(await scope()).toBe('openid email profile');
    expect(await outcome(s, { ...EVE, name: 'a\u0007b' })).toBe('eve@example.com');
    expect(s.db.prepare("SELECT name FROM users WHERE email = 'eve@example.com'").get()?.['name']).toBe('eve');
  });
  it('of the same number at another provider is another one', async () => {
    const s = await site();
    const { one, input } = await s.second();
    const secondId = (await must(s.ada, 'POST', '/sso/providers', input)).id;
    await s.finish(s.ada, ADA, '/me/ties');
    const who = browser(s.url);
    expect((await s.finish(who, ADA, '/sso/sign-in', { providerId: secondId }, one)).code).toBe('notSignedIn');
    expect((await s.finish(who, ADA)).status).toBe(200);
  });
});
