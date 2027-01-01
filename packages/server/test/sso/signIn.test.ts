import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromBase32, PASSWORD } from '../accounts/world.ts';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { CLIENT } from './invented.ts';
import { ADA, EVE, browser, must, site, whoIs } from './site.ts';
import type { Browser, Site } from './site.ts';

const MINUTE = 60_000;
/** Somebody who has connected their account with the provider, and a browser in which nobody is signed in. */
async function connected(s: Site, name = 'Eve', more: Parameters<Site['person']>[1] = {}) {
  const { id, who } = await s.person(name, { tied: `number-of-${name.toLowerCase()}`, ...more });
  return { id, before: who, who: browser(s.url) };
}

describe('signing in with a provider', () => {
  it('works for whoever has connected it, and only the number of the person counts', async () => {
    const s = await site();
    expect(await s.finish(s.ada, ADA, '/me/ties')).toMatchObject({ status: 200, body: { did: 'tie' } });
    const who = browser(s.url);
    expect(await s.there(who, { ...ADA, email: 'other@example.com' })).toEqual({ status: 303, leadsTo: '/sso' });
    expect(await whoIs(who)).toBe('nobody');
    expect((await who.send('POST', '/sso/return', {})).body).toMatchObject({ did: 'signIn' });
    expect(await whoIs(who)).toBe('ada@example.com');
    expect(await must(who, 'GET', '/me/ties')).toMatchObject({ hasPassword: true, ties: [{ provider: { name: 'Company' }, email: 'other@example.com', via: 'self' }] });
    expect(s.audit('addTie')).toEqual([{ userId: s.adaId, targetId: s.adaId, result: 'done', provider: 'Company', via: 'self' }]);
    expect(s.audit('signIn').at(0)).toMatchObject({ userId: s.adaId, result: 'done', provider: 'Company' });
  });
  it('does not count as a password that was entered just now', async () => {
    const s = await site();
    const { who } = await connected(s, 'Eve', { grants: ['settings.manage'] });
    await s.finish(who, EVE);
    expect((await who.send('GET', '/session')).body.confirmedUntil).toBe(null);
    expect((await who.send('DELETE', `/sso/providers/${s.providerId}`)).code).toBe('passwordNeeded');
  });
  it('says the same to everybody it does not let in', async () => {
    const s = await site();
    const { id } = await connected(s, 'Sue');
    const { id: gone } = await connected(s, 'Rob');
    await must(s.ada, 'PATCH', `/users/${id}`, { suspended: true });
    await must(s.ada, 'DELETE', `/users/${gone}`);
    const refused = [];
    // Nobody finds an account by its address here, not even that of the admin.
    for (const member of [{ ...EVE, sub: 'nobody' }, { ...EVE, email: 'ada@example.com' }, { ...EVE, sub: 'number-of-sue' }, { ...EVE, sub: 'number-of-rob' }]) refused.push((await s.finish(browser(s.url), member)).text);
    expect(new Set(refused).size).toBe(1);
    expect(refused[0]).toContain('Nobody here is connected');
    expect(s.audit('signIn').slice(0, 4).map(({ reason }: any) => reason)).toEqual(['removed', 'suspended', 'notConnected', 'notConnected']);
  });
  it('asks for our second factor, unless the provider checks one', async () => {
    const s = await site();
    const { before, who } = await connected(s);
    const secret = fromBase32((await must(before, 'POST', '/me/totp')).secret);
    const code = (steps = 0): string => totpCode(secret, stepAt(new Date(s.now())) + steps);
    s.toNewCode();
    await must(before, 'PUT', '/me/totp', { code: code(-1) });
    expect((await s.finish(who, EVE)).code).toBe('secondFactorNeeded');
    expect(await whoIs(who)).toBe('nobody');
    expect((await who.send('POST', '/sso/return', { code: '000000' })).code).toBe('secondFactorNeeded');
    expect(await must(who, 'POST', '/sso/return', { code: code() })).toMatchObject({ did: 'signIn' });
    expect(await whoIs(who)).toBe('eve@example.com');
    // Used up, also with another right code.
    expect((await who.send('POST', '/sso/return', { code: code(1) })).code).toBe('notSignedIn');
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, { ...s.inputFor(s.other), checksSecondFactor: true });
    expect((await s.finish(browser(s.url), EVE)).status).toBe(200);
  });
  it('through a provider that checks a second factor is enough where one is required', async () => {
    const s = await site();
    const { who } = await connected(s);
    s.db.exec("INSERT INTO settings (key, value) VALUES ('requireSecondFactor', 'true')");
    await s.finish(who, EVE);
    expect((await who.send('GET', '/workspaces')).code).toBe('secondFactorNeeded');
    s.db.exec('UPDATE sso_providers SET checks_second_factor = 1');
    expect((await who.send('GET', '/workspaces')).status).toBe(200);
  });
  it('ends the session that this browser had', async () => {
    const s = await site();
    await connected(s);
    const { who } = await s.person('Bob');
    const old = s.db.prepare('SELECT count(*) AS n FROM sessions').get()?.['n'];
    await s.finish(who, EVE);
    expect(await whoIs(who)).toBe('eve@example.com');
    expect(s.db.prepare('SELECT count(*) AS n FROM sessions').get()?.['n']).toBe(old);
  });
});

describe('the way through', () => {
  const nothing = async (who: Browser): Promise<void> => {
    expect((await who.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    expect(await whoIs(who)).toBe('nobody');
  };
  it('ends in the browser that began, and in no other one', async () => {
    const s = await site();
    await connected(s);
    const [attacker, victim, busy] = [browser(s.url), browser(s.url), browser(s.url)];
    const { address } = await must(attacker, 'POST', '/sso/sign-in', { providerId: s.providerId });
    const link = s.other.approve(address, EVE);
    expect(await victim.comeBack(link)).toEqual({ status: 303, leadsTo: '/sso' });
    await nothing(victim);
    // Also not in one that is on its own way.
    await must(busy, 'POST', '/sso/sign-in', { providerId: s.providerId });
    await busy.comeBack(link);
    await nothing(busy);
    expect(s.other.count('/token')).toBe(0);
    await attacker.comeBack(link);
    expect((await attacker.send('POST', '/sso/return', {})).status).toBe(200);
  });
  it('is open once, for ten minutes, and only the last one of a browser', async () => {
    const s = await site();
    await connected(s);
    const who = browser(s.url);
    const start = async (): Promise<string> => (await must(who, 'POST', '/sso/sign-in', { providerId: s.providerId })).address;
    const first = await start();
    const second = await start();
    await who.comeBack(s.other.approve(first, EVE));
    await nothing(who);
    await who.comeBack(s.other.approve(second, EVE));
    await who.comeBack(s.other.approve(second, ADA));
    expect(s.other.count('/token')).toBe(1);
    expect((await who.send('POST', '/sso/return', {})).status).toBe(200);
    expect((await who.send('POST', '/sso/return', {})).code).toBe('notSignedIn');
    const late = browser(s.url);
    const { address } = await must(late, 'POST', '/sso/sign-in', { providerId: s.providerId });
    s.wait(10 * MINUTE);
    await late.comeBack(s.other.approve(address, EVE));
    await nothing(late);
    const slow = browser(s.url);
    await s.there(slow, EVE);
    s.wait(10 * MINUTE);
    await nothing(slow);
    expect(s.other.count('/token')).toBe(2);
  });
  it('is over when the provider is changed on the way, before the return or after it', async () => {
    const s = await site();
    await connected(s);
    const change = (more = {}) => must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, { ...s.inputFor(s.other), ...more });
    const [before, after] = [browser(s.url), browser(s.url)];
    const { address } = await must(before, 'POST', '/sso/sign-in', { providerId: s.providerId });
    await change();
    await before.comeBack(s.other.approve(address, EVE));
    expect(s.other.count('/token')).toBe(0);
    await nothing(before);
    await s.there(after, EVE);
    await change({ name: 'Renamed' });
    await nothing(after);
    const { one, input } = await s.second();
    const other = browser(s.url);
    await s.there(other, EVE);
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, input);
    await nothing(other);
    expect(one.count('/token')).toBe(0);
  });
  it('is refused when the token is not right, the provider said no, or another one answers', async () => {
    const s = await site();
    await connected(s);
    s.other.lies.claims = (claims) => ({ ...claims, nonce: 'another' });
    const who = browser(s.url);
    expect((await s.finish(who, EVE)).code).toBe('notSignedIn');
    await nothing(who);
    s.other.lies = {};
    for (const change of [(url: URL) => { url.searchParams.set('error', 'access_denied'); }, (url: URL) => { url.searchParams.delete('code'); }, (url: URL) => { url.searchParams.set('iss', 'https://evil.example'); }]) {
      const { address } = await must(who, 'POST', '/sso/sign-in', { providerId: s.providerId });
      const back = s.other.approve(address, EVE);
      change(back);
      expect(await who.comeBack(back)).toEqual({ status: 303, leadsTo: '/sso' });
      await nothing(who);
    }
    expect(s.audit('signIn').map(({ reason }: any) => reason).filter(Boolean)).toEqual(['issuer', 'refusedThere', 'refusedThere', 'notStarted', 'token: nonce']);
  });
  it('begins only at the address that was entered', async () => {
    const s = await site();
    const who = browser(s.url);
    const start = () => who.send('POST', '/sso/sign-in', { providerId: s.providerId });
    await must(s.ada, 'PUT', '/sso/rules', { address: 'https://tables.example.com', passwordsOff: false });
    expect((await start()).code).toBe('conflict');
    s.db.exec("DELETE FROM settings WHERE key = 'signInWithProviders'");
    expect((await start()).code).toBe('notFound');
    expect((await must(who, 'GET', '/sso')).providers).toEqual([]);
  });
  it('makes one session for each of two at once', async () => {
    const s = await site();
    await connected(s);
    const both = [browser(s.url), browser(s.url)];
    expect((await Promise.all(both.map((who) => s.finish(who, EVE)))).map(({ status }) => status)).toEqual([200, 200]);
    expect(s.ties()).toHaveLength(1);
  });
  it('leaves no code, token, state or secret behind', async () => {
    const s = await site({ byAddress: true, domains: ['example.com'], makesAccounts: true });
    const made: string[] = [];
    s.other.lies.token = (token) => { made.push(token); return token; };
    const who = browser(s.url);
    const { address } = await must(who, 'POST', '/sso/sign-in', { providerId: s.providerId });
    const wanted = new URL(address).searchParams;
    const back = s.other.approve(address, EVE);
    await who.comeBack(back);
    const waiting = JSON.stringify(s.db.prepare('SELECT * FROM sso_starts').all());
    await must(who, 'POST', '/sso/return', {});
    s.other.lies.answer = () => ({ error: 'invalid_grant', error_description: 'said-by-the-provider' });
    await s.finish(browser(s.url), EVE);
    await must(s.ada, 'GET', '/sso/providers');
    const tables = s.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => JSON.stringify(s.db.prepare(`SELECT * FROM "${String(name)}"`).all()));
    await s.running.stop();
    const logs = readdirSync(join(s.folder, 'logs')).map((name) => readFileSync(join(s.folder, 'logs', name), 'utf8'));
    expect(logs.join()).toContain('returnFromSso');
    const verifier = s.other.asked.find(({ path }) => path === '/token')?.body.get('code_verifier') ?? '';
    const cookie = who.cookies.get('sso')?.value ?? '';
    const secrets = { code: back.searchParams.get('code'), state: wanted.get('state'), nonce: wanted.get('nonce'), verifier, cookie, token: made[0], access: 'at-of-the-provider', client: CLIENT.secret, password: PASSWORD, said: 'said-by-the-provider' };
    for (const [name, secret] of Object.entries(secrets)) {
      expect(secret?.length, name).toBeGreaterThan(10);
      for (const [place, text] of Object.entries({ waiting, tables: tables.join(), logs: logs.join(), answers: [...who.heard.slice(1), ...s.ada.heard].join() })) expect(text.includes(secret ?? ''), `${name} in ${place}`).toBe(false);
    }
    expect(who.cookies.get('sso')?.line).toMatch(/HttpOnly/i);
    expect(who.cookies.get('sso')?.line).toMatch(/SameSite=Lax/i);
    expect(who.cookies.get('session')?.line).toMatch(/SameSite=Strict/i);
  });
});
