import { describe, expect, it } from 'vitest';
import { OTHER_PASSWORD, PASSWORD, fromBase32 } from '../accounts/world.ts';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { ADA, BOB, EVE, browser, must, site, whoIs } from './site.ts';
import type { Site } from './site.ts';

const seconds = (s: Site): number => Math.floor(s.now() / 1000);
const invited = async (s: Site, email = 'new@example.com'): Promise<string> => (await must(s.ada, 'POST', '/users/invites', { email, groupIds: [] })).secret;

describe('connecting an account', () => {
  it('needs the password, and counts only for the session that asked', async () => {
    const s = await site();
    const { who: bob } = await s.person('Bob');
    s.forget();
    expect((await s.ada.send('POST', '/me/ties', { providerId: s.providerId })).code).toBe('passwordNeeded');
    await must(s.ada, 'POST', '/session/confirm', { password: PASSWORD });
    await s.there(s.ada, ADA, '/me/ties');
    // Somebody else has signed in to this browser meanwhile, and then nobody.
    const [mine, cookies] = [s.ada.cookies.get('session'), s.ada.cookies];
    cookies.set('session', bob.cookies.get('session')!);
    expect((await s.ada.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    expect(s.ties()).toEqual([]);
    cookies.set('session', mine!);
    expect((await s.ada.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    await s.there(s.ada, ADA, '/me/ties');
    cookies.delete('session');
    expect((await s.ada.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    expect(s.ties()).toEqual([]);
  });
  it('that belongs to somebody else here is refused', async () => {
    const s = await site();
    const { id } = await s.person('Eve', { tied: EVE.sub });
    expect((await s.finish(s.ada, EVE, '/me/ties')).code).toBe('conflict');
    await s.finish(s.ada, ADA, '/me/ties');
    expect((await s.finish(s.ada, ADA, '/me/ties')).body.error).toMatchObject({ code: 'conflict', message: 'This account is connected with yours already.' });
    await must(s.ada, 'PATCH', `/users/${id}`, { suspended: true });
    expect((await s.finish(s.ada, EVE, '/me/ties')).code).toBe('conflict');
    await must(s.ada, 'DELETE', `/users/${id}`);
    // Whoever was removed gives it free, for somebody who has shown who they are.
    expect((await s.finish(s.ada, EVE, '/me/ties')).status).toBe(200);
    expect(s.ties().map(({ user_id }) => user_id)).toEqual([s.adaId, s.adaId]);
  });
  it('can be taken back, but not the last way in, and not that of another', async () => {
    const s = await site();
    await s.finish(s.ada, ADA, '/me/ties');
    const elsewhere = browser(s.url);
    await s.finish(elsewhere, ADA);
    const { who } = await s.person('Eve', { password: false, tied: EVE.sub });
    await s.finish(who, EVE);
    const [own] = (await must(who, 'GET', '/me/ties')).ties;
    const [ofAda] = (await must(s.ada, 'GET', '/me/ties')).ties;
    s.db.prepare("UPDATE sessions SET confirmed_at = ? WHERE confirmed_at IS NULL").run(new Date(s.now()).toISOString());
    expect((await who.send('DELETE', `/me/ties/${ofAda.id}`)).code).toBe('notFound');
    expect((await who.send('DELETE', `/me/ties/${own.id}`)).code).toBe('conflict');
    await s.finish(who, { ...EVE, sub: 'second-number' }, '/me/ties');
    expect((await who.send('DELETE', `/me/ties/${own.id}`)).status).toBe(200);
    expect((await who.send('DELETE', `/me/ties/${ofAda.id}`)).code).toBe('notFound');
    expect((await s.ada.send('DELETE', `/me/ties/${ofAda.id}`)).status).toBe(200);
    // One of the other sessions may have come in with it.
    expect([await whoIs(elsewhere), await whoIs(s.ada)]).toEqual(['nobody', 'ada@example.com']);
  });
  it('by oneself does not outlive a new password from an admin, or being suspended', async () => {
    const s = await site();
    const { id, who } = await s.person('Eve');
    const connect = (sub: string) => s.finish(who, { ...EVE, sub }, '/me/ties');
    await connect('an-intruder');
    const { secret } = await must(s.ada, 'POST', `/users/${id}/reset`);
    await must(browser(s.url), 'POST', '/password/reset', { secret, password: OTHER_PASSWORD });
    expect(s.ties()).toEqual([]);
    await must(who, 'POST', '/session', { email: 'eve@example.com', password: OTHER_PASSWORD });
    await connect('an-intruder');
    await must(who, 'PUT', '/me/password', { password: PASSWORD, removeAccess: false });
    expect(s.ties()).toHaveLength(1);
    await must(who, 'PUT', '/me/password', { password: OTHER_PASSWORD, removeAccess: true });
    expect(s.ties()).toEqual([]);
    await connect('an-intruder');
    await must(s.ada, 'PATCH', `/users/${id}`, { suspended: true });
    expect(s.ties()).toEqual([]);
  });
});

describe('showing once more who one is', () => {
  const confirm = '/session/confirm/provider';
  it('works with a sign-in at the provider from after the question', async () => {
    const s = await site();
    const { who } = await s.person('Eve', { password: false, tied: EVE.sub, grants: ['settings.manage'] });
    await s.finish(who, EVE);
    const sensitive = async (): Promise<string | undefined> => (await who.send('PUT', '/sso/rules', { address: s.url, passwordsOff: false })).code;
    expect(await sensitive()).toBe('passwordNeeded');
    const { address } = await must(who, 'POST', confirm, { providerId: s.providerId });
    expect(new URL(address).searchParams.get('prompt')).toBe('login');
    expect(new URL(address).searchParams.get('max_age')).toBe('0');
    expect((await s.finish(who, EVE, confirm)).body.error.message).toContain('Ask an admin for a link');
    expect((await s.finish(who, { ...EVE, authTime: seconds(s) - 2 }, confirm)).code).toBe('passwordNeeded');
    await s.person('Bob', { tied: BOB.sub });
    for (const member of [BOB, { ...BOB, sub: 'nobody' }]) expect((await s.finish(who, { ...member, authTime: seconds(s) + 1 }, confirm)).code).toBe('passwordNeeded');
    expect(await sensitive()).toBe('passwordNeeded');
    const old = who.cookies.get('session')?.value;
    expect((await s.finish(who, { ...EVE, authTime: seconds(s) + 1 }, confirm)).body.did).toBe('confirm');
    expect(who.cookies.get('session')?.value).not.toBe(old);
    expect(await sensitive()).toBe(undefined);
    s.wait(10 * 60_000);
    expect(await sensitive()).toBe('passwordNeeded');
    expect(s.audit('confirmWithProvider').map(({ reason }: any) => reason)).toEqual(['otherAccount', 'otherAccount', 'signedInBefore', 'noTime']);
  });
  it('is not possible with a provider that is not connected, and opens no session', async () => {
    const s = await site();
    expect((await s.ada.send('POST', confirm, { providerId: s.providerId })).code).toBe('notFound');
    const { who } = await s.person('Eve', { tied: EVE.sub });
    await s.there(who, { ...EVE, authTime: seconds(s) + 1 }, confirm);
    who.cookies.delete('session');
    expect((await who.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    expect(await whoIs(who)).toBe('nobody');
  });
  it('asks for the code of the authenticator app too', async () => {
    const s = await site();
    const { who } = await s.person('Eve', { tied: EVE.sub });
    const secret = fromBase32((await must(who, 'POST', '/me/totp')).secret);
    const code = (steps = 0): string => totpCode(secret, stepAt(new Date(s.now())) + steps);
    s.toNewCode();
    await must(who, 'PUT', '/me/totp', { code: code(-1) });
    s.forget();
    expect((await s.finish(who, { ...EVE, authTime: seconds(s) + 1 }, confirm)).code).toBe('secondFactorNeeded');
    expect((await who.send('DELETE', '/me/totp')).code).toBe('passwordNeeded');
    expect((await who.send('POST', '/sso/return', { code: code() })).status).toBe(200);
    expect((await who.send('DELETE', '/me/totp')).status).toBe(200);
  });
});

describe('an invite', () => {
  const accept = '/invites/accept-with-provider';
  it('can be accepted with a provider, whatever the address there', async () => {
    const s = await site();
    const secret = await invited(s);
    const who = browser(s.url);
    expect((await s.finish(who, EVE, accept, { providerId: s.providerId, secret, name: 'Eve New' })).body.did).toBe('invite');
    expect((await who.send('GET', '/session')).body).toMatchObject({ user: { email: 'new@example.com', name: 'Eve New' }, confirmedUntil: null });
    expect((await must(who, 'GET', '/me/ties'))).toMatchObject({ hasPassword: false, ties: [{ via: 'invite', email: 'eve@example.com' }] });
    expect((await browser(s.url).send('POST', accept, { providerId: s.providerId, secret, name: 'Again' })).code).toBe('notFound');
    expect(s.audit('acceptInvite')).toMatchObject([{ result: 'done', provider: 'Company', invitedBy: s.adaId }]);
  });
  it('counts as it is at the end, not as it was at the beginning', async () => {
    const s = await site();
    const [first, second] = [browser(s.url), browser(s.url)];
    const secret = await invited(s);
    await s.there(first, EVE, accept, { providerId: s.providerId, secret, name: 'First' });
    await s.there(second, BOB, accept, { providerId: s.providerId, secret, name: 'Second' });
    expect((await first.send('POST', '/sso/return', {})).status).toBe(200);
    expect((await second.send('POST', '/sso/return', {})).code).toBe('notFound');
    const late = await invited(s, 'late@example.com');
    await s.there(second, BOB, accept, { providerId: s.providerId, secret: late, name: 'Late' });
    await must(s.ada, 'DELETE', `/users/invites/${(await must(s.ada, 'GET', '/users/invites')).invites[0].id}`);
    expect((await second.send('POST', '/sso/return', {})).code).toBe('notFound');
    expect(s.ties()).toHaveLength(1);
  });
  it('gives nobody the account of somebody else, but lets somebody come back who was removed', async () => {
    const s = await site();
    const { id } = await s.person('Eve', { tied: EVE.sub });
    const secret = await invited(s);
    const take = () => s.finish(browser(s.url), EVE, accept, { providerId: s.providerId, secret, name: 'Eve' });
    expect((await take()).code).toBe('conflict');
    await must(s.ada, 'DELETE', `/users/${id}`);
    expect((await take()).status).toBe(200);
    expect(s.ties()).toHaveLength(1);
    expect(s.ties()[0]?.['user_id']).not.toBe(id);
  });
});
