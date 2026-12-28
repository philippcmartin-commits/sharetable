import { describe, expect, it } from 'vitest';
import { accountPorts } from '../../src/handlers/accounts.ts';
import { totpCode, stepAt } from '../../src/accounts/totp.ts';
import { DAY, MINUTE, OTHER_PASSWORD, PASSWORD, addBase, auditOf, fromBase32 } from '../accounts/world.ts';
import { site } from './client.ts';
import type { Browser, Site } from './client.ts';

const ada = { email: 'ada@example.com', password: PASSWORD };
async function withAdmin(): Promise<Site & { admin: Browser }> {
  const s = await site();
  const admin = s.browser();
  expect((await admin.send('POST', '/setup', { code: s.setupCode, name: 'Ada', ...ada })).status).toBe(200);
  return { ...s, admin };
}

describe('over HTTP', () => {
  it('the first admin is set up once, and secrets are only in cookies', async () => {
    const s = await site();
    const browser = s.browser();
    expect((await browser.send('GET', '/setup')).body).toEqual({ needed: true });
    const answer = await browser.send('POST', '/setup', { code: s.setupCode, name: 'Ada', ...ada });
    expect(Object.keys(answer.body)).toEqual(['csrfToken']);
    expect(answer.setCookies[0]).toMatch(/^session=sharetable_session_[\w-]+; Max-Age=\d+; Path=\/; HttpOnly; SameSite=Strict$/);
    expect((await s.browser().send('POST', '/setup', { code: s.setupCode, name: 'Eve', ...ada })).code).toBe('notFound');
    expect(auditOf(s.w, 'setup').map(({ details }) => details['result'])).toEqual(['failed', 'done']);
  });
  it('a reload gets the same CSRF token again, and a change without it is refused', async () => {
    const { admin } = await withAdmin();
    const before = admin.csrf;
    expect((await admin.send('GET', '/session')).body).toMatchObject({ user: { email: ada.email }, csrfToken: before, canManageUsers: true, mustSetUpTotp: false });
    admin.csrf = 'wrong';
    expect((await admin.send('POST', '/groups', { name: 'Team' })).code).toBe('wrongCsrfToken');
  });
  it('signing in sets a device cookie that stays after signing out', async () => {
    const { admin, w } = await withAdmin();
    await admin.send('DELETE', '/session');
    expect(admin.cookies.has('session')).toBe(false);
    const { setCookies, body } = await admin.send('POST', '/session', ada);
    expect(setCookies.find((one) => one.startsWith('device='))).toMatch(/HttpOnly; SameSite=Strict/);
    expect(JSON.stringify(body)).not.toContain('sharetable_');
    const device = admin.cookies.get('device');
    await admin.send('DELETE', '/session');
    expect(admin.cookies.get('device')).toBe(device);
    expect((await admin.send('GET', '/session')).code).toBe('notSignedIn');
    expect(auditOf(w, 'signOut')).toHaveLength(2);
  });
  it('every action has exactly one audit entry, whoever refused it', async () => {
    const { admin, w, browser } = await withAdmin();
    await browser().send('POST', '/session', { ...ada, password: 'wrong-password' });
    await admin.send('POST', '/groups', { name: 'Team' });
    await admin.send('POST', '/groups', { name: 'team' });
    w.wait(10 * MINUTE);
    await admin.send('POST', '/users/invites', { email: 'x@example.com' });
    const results = (action: string) => auditOf(w, action).map(({ details, userId }) => [details['result'], userId !== null]);
    expect(results('signIn')).toEqual([['failed', false]]);
    expect(results('createGroup')).toEqual([['failed', true], ['done', true]]);
    expect(results('invite')).toEqual([['failed', true]]);
  });
  it('guessing is slowed down and does not fill the audit log', async () => {
    const { w, browser, logs } = await withAdmin();
    const codes = [];
    for (let n = 0; n < 9; n += 1) codes.push((await browser().send('POST', '/session', { ...ada, password: `wrong ${n}` })).code);
    expect(codes).toEqual([...Array(5).fill('notSignedIn'), ...Array(4).fill('tooManyRequests')]);
    expect(auditOf(w, 'signIn')).toHaveLength(5);
    expect(logs.filter(({ status }) => status === 429)).toHaveLength(4);
  });
  it('a new password keeps the API tokens unless the person wants them gone, and no secret in the path is logged', async () => {
    const { admin, w } = await withAdmin();
    const change = async (body: object) => (await admin.send('PUT', '/me/password', body)).status;
    const count = () => (w.db.prepare('SELECT count(*) AS n FROM api_tokens').get() as { n: number }).n;
    const [baseId, { user }] = [addBase(w), (await admin.send('GET', '/session')).body];
    for (const permission of ['record.read', 'token.create'] as const) w.allow(user.id, permission, baseId);
    const token = await admin.send('POST', '/me/tokens', { name: 'Sync', baseIds: [baseId], canWrite: false });
    expect(token.status).toBe(200);
    expect((await admin.send('DELETE', `/me/tokens/${token.body['secret']}`)).code).toBe('notFound');
    expect(auditOf(w, 'removeToken').map(({ targetId }) => targetId)).toEqual([null]);
    expect([await change({ password: OTHER_PASSWORD }), count()]).toEqual([200, 1]);
    expect([await change({ password: PASSWORD, removeAccess: true }), count()]).toEqual([200, 0]);
  });
  it('a sensitive change asks for the password again and renews the cookie', async () => {
    const { admin, w } = await withAdmin();
    w.wait(10 * MINUTE);
    expect((await admin.send('PATCH', '/settings', { sessionIdleMinutes: 60 })).code).toBe('passwordNeeded');
    const [cookie, csrf] = [admin.cookies.get('session'), admin.csrf];
    expect((await admin.send('POST', '/session/confirm', { password: PASSWORD })).status).toBe(200);
    expect(admin.cookies.get('session')).not.toBe(cookie);
    expect(admin.csrf).not.toBe(csrf);
    expect((await admin.send('PATCH', '/settings', { sessionIdleMinutes: 60 })).body).toMatchObject({ sessionIdleMinutes: 60 });
  });
  it('an invite can be listed, withdrawn and accepted', async () => {
    const { admin, browser } = await withAdmin();
    const invite = async (email: string) => (await admin.send('POST', '/users/invites', { email })).body['secret'] as string;
    const [kept, withdrawn] = [await invite('ben@example.com'), await invite('eve@example.com')];
    const list = (await admin.send('GET', '/users/invites')).body['invites'] as { id: string; email: string }[];
    expect(list.map(({ email }) => email).sort()).toEqual(['ben@example.com', 'eve@example.com']);
    expect(JSON.stringify(list)).not.toMatch(/secret/i);
    await admin.send('DELETE', `/users/invites/${list.find(({ email }) => email.startsWith('eve'))?.id}`);
    const ben = browser();
    const accept = (secret: string) => ben.send('POST', '/invites/accept', { secret, name: 'Ben', password: OTHER_PASSWORD });
    expect((await accept(withdrawn)).code).toBe('notFound');
    expect((await accept(kept)).status).toBe(200);
    for (const url of ['/users', '/users/invites', '/groups', '/settings', '/audit']) expect((await ben.send('GET', url)).code, url).toBe('notAllowed');
    expect((await ben.send('GET', '/me/sessions')).body['sessions']).toHaveLength(1);
    expect((await admin.send('GET', '/users')).body['users']).toHaveLength(2);
  });
  it('a required second factor blocks everything but its setup', async () => {
    const { admin, w } = await withAdmin();
    await admin.send('PATCH', '/settings', { requireSecondFactor: true });
    expect((await admin.send('GET', '/users')).code).toBe('secondFactorNeeded');
    expect((await admin.send('GET', '/session')).body).toMatchObject({ mustSetUpTotp: true, canManageUsers: false });
    const { secret } = (await admin.send('POST', '/me/totp')).body;
    const done = await admin.send('PUT', '/me/totp', { code: totpCode(fromBase32(secret), stepAt(w.accounts.clock())) });
    expect(done.body['recoveryCodes']).toHaveLength(10);
    expect((await admin.send('GET', '/users')).status).toBe(200);
    w.wait(MINUTE);
    const again = (code?: string) => admin.send('POST', '/session', { ...ada, ...(code ? { code } : {}) });
    expect((await again()).code).toBe('secondFactorNeeded');
    expect((await again(done.body['recoveryCodes'][0])).status).toBe(200);
  });
  it('a token works until its end, and one without an end stays', async () => {
    const { admin, w } = await withAdmin();
    const baseId = addBase(w);
    const { user } = (await admin.send('GET', '/session')).body;
    for (const permission of ['record.read', 'token.create'] as const) w.allow(user.id, permission, baseId);
    const create = async (more: object) => (await admin.send('POST', '/me/tokens', { name: 'Script', baseIds: [baseId], canWrite: false, ...more })).body['secret'] as string;
    const [ending, endless] = [await create({ expiresAt: '2026-12-26T10:00:00Z' }), await create({})];
    const works = (secret: string) => accountPorts(w.accounts).token(secret) !== null;
    w.wait(DAY - MINUTE);
    expect([works(ending), works(endless)]).toEqual([true, true]);
    w.wait(MINUTE);
    expect([works(ending), works(endless)]).toEqual([false, true]);
    expect(JSON.stringify((await admin.send('GET', '/me/tokens')).body)).not.toContain('sharetable_token');
  });
});
