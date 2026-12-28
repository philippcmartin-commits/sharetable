import { describe, expect, it } from 'vitest';
import {
  cleanUp, csrfMatches, endOwnSession, endSession, endSessionsOf, listOwnSessions, listSessions, removeUser, resolveSession, sessionInfo, signIn, signOut, startViewAs, stopViewAs, updateSettings, updateUser,
} from '../../src/accounts/index.ts';
import { HOME, HOUR, MINUTE, SECOND, add, addBase, auditOf, codeOf, isOpen, tryAs, withAdmin } from './world.ts';

describe('sessions', () => {
  it('give the actor, and only hashes are stored', async () => {
    const w = await withAdmin();
    const { secret, csrfToken, sessionId } = w.admin.session;
    expect(resolveSession(w.accounts, secret)).toMatchObject({ kind: 'full', actor: { kind: 'user', userId: w.admin.id, sessionId } });
    expect(resolveSession(w.accounts, `${secret}x`)).toBeNull();
    expect(Buffer.from(secret.replace('sharetable_session_', ''), 'base64url')).toHaveLength(32);
    const stored = JSON.stringify(w.db.prepare('SELECT * FROM sessions').all());
    expect(stored.includes(secret) || stored.includes(csrfToken)).toBe(false);
  });
  it('check the CSRF token', async () => {
    const w = await withAdmin();
    const other = await signIn(w.accounts, tryAs(w.admin.email));
    const { secret, csrfToken } = w.admin.session;
    expect(csrfMatches(secret, csrfToken)).toBe(true);
    for (const token of ['', 'x', secret, other.csrfToken]) expect(csrfMatches(secret, token)).toBe(false);
  });
  it('can be seen and ended by their owner, and by nobody else this way', async () => {
    const w = await withAdmin();
    const [grace, other] = [await add(w, 'Grace'), await signIn(w.accounts, tryAs('grace@example.com'))];
    expect(listOwnSessions(w.accounts, grace.own).map(({ id, current }) => [id, current]).sort()).toEqual([[grace.session.sessionId, true], [other.sessionId, false]].sort());
    expect(await codeOf(() => endOwnSession(w.accounts, grace.own, w.admin.session.sessionId))).toBe('notFound');
    endOwnSession(w.accounts, grace.own, other.sessionId);
    expect([isOpen(w, { session: other }), isOpen(w, grace), isOpen(w, w.admin)]).toEqual([false, true, true]);
  });
  it('end after the idle time', async () => {
    const w = await withAdmin();
    w.wait(12 * HOUR - SECOND);
    expect(isOpen(w, w.admin)).toBe(true);
    w.wait(12 * HOUR - SECOND);
    expect(isOpen(w, w.admin)).toBe(true);
    w.wait(12 * HOUR);
    expect(isOpen(w, w.admin)).toBe(false);
    expect(w.accounts.data.sessions.byId(w.admin.session.sessionId)).toBeNull();
  });
  it('end after the maximum age, also when used all the time', async () => {
    const w = await withAdmin();
    for (let hours = 0; hours < 30 * 24 - 6; hours += 6) { w.wait(6 * HOUR); expect(isOpen(w, w.admin)).toBe(true); }
    w.wait(6 * HOUR);
    expect(isOpen(w, w.admin)).toBe(false);
  });
  it('follow shorter times in the settings at once', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    w.wait(2 * HOUR);
    updateSettings(w.accounts, w.admin.caller, { sessionMaxHours: 1 });
    expect(isOpen(w, ben)).toBe(false);
  });
  it('write the last use at most once a minute', async () => {
    const w = await withAdmin();
    const last = () => w.accounts.data.sessions.byId(w.admin.session.sessionId)?.lastUsedAt;
    const start = last();
    w.wait(59 * SECOND);
    isOpen(w, w.admin);
    expect(last()).toBe(start);
    w.wait(SECOND);
    isOpen(w, w.admin);
    expect(last()).not.toBe(start);
  });
  it('end at once when roles changed, except the one named', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    endSessionsOf(w.accounts, [w.admin.id, ben.id], w.admin.session.sessionId);
    expect([w.admin, ben, cleo].map((one) => isOpen(w, one))).toEqual([true, false, true]);
  });
  it('end with sign-out, suspension and removal', async () => {
    const w = await withAdmin();
    const [ben, cleo, dan] = [await add(w, 'Ben'), await add(w, 'Cleo'), await add(w, 'Dan')];
    signOut(w.accounts, ben.own);
    updateUser(w.accounts, w.admin.caller, cleo.id, { suspended: true });
    removeUser(w.accounts, w.admin.caller, dan.id);
    expect([ben, cleo, dan].map((one) => isOpen(w, one))).toEqual([false, false, false]);
  });
  it('are listed and ended by a user manager only', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    await signIn(w.accounts, tryAs(ben.email, { device: 'Firefox on Windows' }));
    const list = listSessions(w.accounts, w.admin.caller, ben.id);
    expect(list.map((one) => one.device).sort()).toEqual(['Firefox on Windows', null]);
    expect(Object.keys(list[0] ?? {}).some((name) => /hash|secret/i.test(name))).toBe(false);
    expect(await codeOf(() => listSessions(w.accounts, ben.caller, w.admin.id))).toBe('notAllowed');
    expect(await codeOf(() => endSession(w.accounts, ben.caller, w.admin.id, w.admin.session.sessionId))).toBe('notAllowed');
    expect(await codeOf(() => endSession(w.accounts, w.admin.caller, ben.id, w.admin.session.sessionId))).toBe('notFound');
    endSession(w.accounts, w.admin.caller, ben.id, ben.session.sessionId);
    expect(isOpen(w, ben)).toBe(false);
  });
  it('are deleted when they are over', async () => {
    const w = await withAdmin();
    w.wait(13 * HOUR);
    cleanUp(w.accounts);
    expect(w.db.prepare('SELECT count(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });
  it('tell the app who is signed in', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const info = (secret: string) => { const session = resolveSession(w.accounts, secret); return session && sessionInfo(w.accounts, session); };
    expect(info(w.admin.session.secret)).toMatchObject({ user: { email: 'ada@example.com' }, secondFactor: false, mustSetUpTotp: false, canManageUsers: true, viewingAs: null });
    expect(info(ben.session.secret)).toMatchObject({ canManageUsers: false, canManageSettings: false });
  });
});

describe('view as this user', () => {
  it('needs access.manage in the base, now and at every request', async () => {
    const w = await withAdmin();
    const [ben, base] = [await add(w, 'Ben'), addBase(w)];
    const actor = () => { const session = resolveSession(w.accounts, w.admin.session.secret); return session?.kind === 'full' ? session.actor : null; };
    expect(await codeOf(() => startViewAs(w.accounts, w.admin.caller, base, ben.id))).toBe('notFound');
    w.allow(w.admin.id, 'access.manage', base);
    startViewAs(w.accounts, w.admin.caller, base, ben.id);
    expect(actor()).toMatchObject({ userId: w.admin.id, viewingAs: { userId: ben.id, baseId: base } });
    const session = resolveSession(w.accounts, w.admin.session.secret)!;
    expect(sessionInfo(w.accounts, session).viewingAs).toEqual({ userId: ben.id, baseId: base, name: 'Ben' });
    expect(auditOf(w, 'viewAsUser')[0]).toMatchObject({ userId: w.admin.id, targetId: ben.id, details: { result: 'done', baseId: base } });
    stopViewAs(w.accounts, w.admin.own);
    expect(actor()?.viewingAs).toBeUndefined();
    startViewAs(w.accounts, w.admin.caller, base, ben.id);
    w.forbid(w.admin.id, 'access.manage', base);
    expect(actor()?.viewingAs).toBeUndefined();
    w.allow(w.admin.id, 'access.manage', base);
    expect(actor()?.viewingAs).toBeUndefined();
  });
  it('allows no changes to accounts meanwhile', async () => {
    const w = await withAdmin();
    const [ben, base] = [await add(w, 'Ben'), addBase(w)];
    const viewing = { actor: { ...w.admin.actor, viewingAs: { userId: ben.id, baseId: base } }, address: HOME };
    expect(await codeOf(() => updateUser(w.accounts, viewing, ben.id, { name: 'X' }))).toBe('notAllowed');
    w.wait(MINUTE);
    expect(await codeOf(() => startViewAs(w.accounts, viewing, base, ben.id))).toBe('notAllowed');
  });
});
