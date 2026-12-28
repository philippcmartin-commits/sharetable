import { describe, expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { CLIENT } from './invented.ts';
import { ADA, EVE, browser, must, site, whoIs } from './site.ts';
import type { Site } from './site.ts';

const signIn = (s: Site, name: string) => browser(s.url).send('POST', '/session', { email: `${name}@example.com`, password: PASSWORD });
const rules = (s: Site, passwordsOff: boolean) => s.ada.send('PUT', '/sso/rules', { address: s.url, passwordsOff });

describe('connecting a provider', () => {
  it('asks it who it is, and never shows the secret again', async () => {
    const s = await site();
    const answer = await s.ada.send('GET', '/sso/providers');
    expect(answer.body).toMatchObject({ providers: [{ id: s.providerId, name: 'Company', issuer: s.other.issuer, needsSecret: false, people: 0, onlyWay: 0 }], address: s.url, passwordsOff: false, keepPassword: [{ name: 'Ada', hasPassword: true }], onlyPassword: 0 });
    const { one, input } = await s.second();
    const { secret: _, ...without } = input;
    const wrong: [object, string][] = [
      [without, 'secret'], [{ ...input, issuer: `${input.issuer}/` }, 'issuer'], [{ ...input, issuer: 'https://127.0.0.1:1' }, 'issuer'], [{ ...input, ownNetwork: false }, 'issuer'],
      [{ ...input, issuer: input.issuer.replace('https', 'http') }, 'issuer'], [{ ...input, byAddress: true }, 'domains'], [{ ...input, makesAccounts: true }, 'byAddress'],
    ];
    for (const [body, at] of wrong) expect((await s.ada.send('POST', '/sso/providers', body)).body.error.path?.at(-1), JSON.stringify(body)).toBe(at);
    expect((await s.ada.send('POST', '/sso/providers', s.inputFor(s.other))).code).toBe('conflict');
    expect(one.count('/token')).toBe(0);
    expect((s.audit('addSsoProvider')).map(({ reason, issuer }: any) => reason && [reason, issuer]).filter(Boolean)).toContainEqual(['unreachable', 'https://127.0.0.1:1']);
  });
  it('allows five', async () => {
    const s = await site();
    for (let n = 2; n <= 5; n++) await must(s.ada, 'POST', '/sso/providers', (await s.second()).input);
    expect((await s.ada.send('POST', '/sso/providers', (await s.second()).input)).code).toBe('conflict');
  });
  it('needs the secret again for another client, issuer or network, so it is never sent elsewhere', async () => {
    const s = await site();
    const { one, input } = await s.second();
    const { secret: _, ...same } = s.inputFor(s.other);
    const change = (body: object) => s.ada.send('PUT', `/sso/providers/${s.providerId}`, body);
    for (const more of [{ issuer: input.issuer }, { clientId: 'another' }, { ownNetwork: false }]) expect((await change({ ...same, ...more })).body.error.path, JSON.stringify(more)).toEqual(['secret']);
    expect((await change({ ...same, name: 'Renamed' })).status).toBe(200);
    // Somebody writes another address straight into the database.
    s.db.prepare('UPDATE sso_providers SET issuer = ?').run(one.issuer);
    expect((await browser(s.url).send('POST', '/sso/sign-in', { providerId: s.providerId })).status).toBe(500);
    expect(one.asked.some(({ body, authorization }) => `${body.toString()}${authorization}`.includes(CLIENT.secret))).toBe(false);
  });
  it('to find people by their address needs the right to manage people too', async () => {
    const s = await site();
    const { who } = await s.person('Sam', { grants: ['settings.manage'] });
    const reach = { byAddress: true, domains: ['example.com'] };
    const change = (more: object) => who.send('PUT', `/sso/providers/${s.providerId}`, s.inputFor(s.other, more));
    expect((await change({ name: 'By Sam' })).status).toBe(200);
    expect((await change(reach)).code).toBe('notAllowed');
    expect((await who.send('POST', '/sso/providers', (await s.second(reach)).input)).code).toBe('notAllowed');
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, s.inputFor(s.other, reach));
    expect((await change({ ...reach, name: 'By Sam' })).status).toBe(200);
    for (const more of [{ domains: ['example.com', 'example.org'] }, { makesAccounts: true }, { confirmsAddresses: true }, { clientId: 'another' }]) expect((await change({ ...reach, ...more })).code, JSON.stringify(more)).toBe('notAllowed');
    expect((await change({})).status).toBe(200);
  });
  it('with another issuer disconnects everybody and ends what came in through it', async () => {
    const s = await site();
    const { who } = await s.person('Eve', { tied: EVE.sub });
    await s.finish(who, EVE);
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, s.inputFor(s.other, { clientId: CLIENT.id, name: 'Same' }));
    expect(s.ties()).toHaveLength(1);
    expect(await whoIs(who)).toBe('eve@example.com');
    await must(s.ada, 'PUT', `/sso/providers/${s.providerId}`, (await s.second()).input);
    expect(s.ties()).toEqual([]);
    expect(await whoIs(who)).toBe('nobody');
    expect(await whoIs(s.ada)).toBe('ada@example.com');
  });
});

describe('the last way in', () => {
  it.each(['users.manage', 'settings.manage', 'owner'])('of somebody with %s stays', async (power) => {
    const s = await site();
    const { id, who } = await s.person('Eve', { password: false, tied: EVE.sub, grants: power === 'owner' ? [] : [power] });
    if (power === 'owner') {
      const workspace = (await must(s.ada, 'POST', '/workspaces', { name: 'Studio' })).id;
      s.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES ('gra1', 'user', ?, 'workspace', ?, 'owner', 't')").run(id, workspace);
    }
    await s.finish(who, EVE);
    expect((await must(s.ada, 'GET', '/sso/providers')).providers[0]).toMatchObject({ people: 1, onlyWay: 1 });
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).code).toBe('conflict');
    expect((await s.ada.send('PUT', `/sso/providers/${s.providerId}`, (await s.second()).input)).code).toBe('conflict');
    expect(s.ties()).toHaveLength(1);
    s.db.prepare('UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE id = ?) WHERE id = ?').run(s.adaId, id);
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).status).toBe(200);
    expect(await whoIs(who)).toBe('nobody');
  });
  it('of everybody else does not hold up an admin', async () => {
    const s = await site();
    const { who } = await s.person('Eve', { password: false, tied: EVE.sub });
    await s.finish(who, EVE);
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).status).toBe(200);
    expect([s.ties(), await whoIs(who)]).toEqual([[], 'nobody']);
  });
});

describe('when nobody signs in with a password', () => {
  it('Owners and whoever manages the settings still can, and nobody learns who that is', async () => {
    const s = await site();
    await s.person('Eve', { tied: EVE.sub });
    const { id: owner } = await s.person('Olga');
    const workspace = (await must(s.ada, 'POST', '/workspaces', { name: 'Studio' })).id;
    s.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES ('gra1', 'user', ?, 'workspace', ?, 'owner', 't')").run(owner, workspace);
    expect((await rules(s, true)).status).toBe(200);
    const [eve, nobody] = [await signIn(s, 'eve'), await signIn(s, 'nobody')];
    expect([eve.status, eve.text]).toEqual([nobody.status, nobody.text]);
    expect((s.audit('signIn')[1] as any).reason).toBe('onlyWithProvider');
    expect([(await signIn(s, 'ada')).status, (await signIn(s, 'olga')).status]).toEqual([200, 200]);
    const who = browser(s.url);
    expect((await s.finish(who, EVE)).status).toBe(200);
    // It still shows who one is.
    expect((await who.send('POST', '/session/confirm', { password: PASSWORD })).status).toBe(200);
    const [tie] = (await must(who, 'GET', '/me/ties')).ties;
    expect((await who.send('DELETE', `/me/ties/${tie.id}`)).code).toBe('conflict');
    expect((await must(s.ada, 'GET', '/sso/providers')).keepPassword.map(({ name }: any) => name)).toEqual(['Ada', 'Olga']);
    expect(await must(browser(s.url), 'GET', '/sso')).toMatchObject({ passwordsOff: true });
  });
  it('a new password from an admin takes nobody the only way in', async () => {
    const s = await site();
    const { id, who } = await s.person('Eve');
    await s.finish(who, EVE, '/me/ties');
    await rules(s, true);
    const reset = async () => {
      const { secret } = await must(s.ada, 'POST', `/users/${id}/reset`);
      await must(browser(s.url), 'POST', '/password/reset', { secret, password: 'violet-Gravel-tuba-31' });
    };
    await reset();
    expect(s.ties()).toHaveLength(1);
    s.db.prepare("INSERT INTO sso_ties VALUES ('tie1', ?, 'another-number', ?, NULL, 'invite', 't', NULL)").run(s.providerId, id);
    await reset();
    expect(s.ties()).toEqual([{ subject: 'another-number', user_id: id, via: 'invite' }]);
  });
  it('invites are only accepted with a provider', async () => {
    const s = await site();
    const { secret } = await must(s.ada, 'POST', '/users/invites', { email: 'new@example.com', groupIds: [] });
    await must(s.ada, 'PUT', '/sso/rules', { address: s.url, passwordsOff: true });
    expect((await browser(s.url).send('POST', '/invites/accept', { secret, name: 'New', password: PASSWORD })).code).toBe('conflict');
    expect((await s.finish(browser(s.url), EVE, '/invites/accept-with-provider', { providerId: s.providerId, secret, name: 'New' })).status).toBe(200);
  });
  it('needs a provider, a door for the emergency, and a way for everybody who manages people', async () => {
    const s = await site();
    const { id } = await s.person('Mia', { grants: ['users.manage'] });
    expect((await rules(s, true)).code).toBe('conflict');
    s.db.prepare("INSERT INTO sso_ties VALUES ('tie1', ?, 'number-of-mia', ?, NULL, 'self', 't', NULL)").run(s.providerId, id);
    const hash = String(s.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(s.adaId)?.['password_hash']);
    s.db.prepare("UPDATE users SET password_hash = '' WHERE id = ?").run(s.adaId);
    expect((await rules(s, true)).code).toBe('conflict');
    s.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, s.adaId);
    expect((await rules(s, true)).status).toBe(200);
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).code).toBe('conflict');
    expect((await rules(s, false)).status).toBe(200);
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).status).toBe(200);
    expect((await rules(s, true)).code).toBe('conflict');
  });
  it('the last provider stays', async () => {
    const s = await site();
    await rules(s, true);
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).code).toBe('conflict');
    const other = (await must(s.ada, 'POST', '/sso/providers', (await s.second()).input)).id;
    expect((await s.ada.send('DELETE', `/sso/providers/${s.providerId}`)).status).toBe(200);
    // One whose secret was lost lets nobody in.
    await rules(s, false);
    s.db.prepare("UPDATE sso_providers SET secret_encrypted = '' WHERE id = ?").run(other);
    expect((await rules(s, true)).code).toBe('conflict');
  });
  it('a password from the server machine opens the door of an admin again', async () => {
    const s = await site();
    const { createResetCodeOnServer } = await import('../../src/accounts/index.ts');
    await s.finish(s.ada, ADA, '/me/ties');
    await rules(s, true);
    const made = createResetCodeOnServer(s.accounts, 'ada@example.com');
    await must(browser(s.url), 'POST', '/password/reset', { secret: made?.secret, password: 'violet-Gravel-tuba-31' });
    expect((await browser(s.url).send('POST', '/session', { email: 'ada@example.com', password: 'violet-Gravel-tuba-31' })).status).toBe(200);
  });
});
