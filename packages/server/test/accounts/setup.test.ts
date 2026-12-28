import { describe, expect, it } from 'vitest';
import { accountRoutes } from '../../../shared/src/api/routes/accounts.ts';
import { listUsers, prepareSetup, readSettings, setup, setupState } from '../../src/accounts/index.ts';
import { PASSWORD_MIN } from '../../src/accounts/passwordRules.ts';
import { HOME, PASSWORD, auditOf, codeOf, isOpen, withAdmin, world } from './world.ts';

const input = (code: string, email = 'ada@example.com') => ({ code, email, name: 'Ada', password: PASSWORD, address: HOME });

describe('first admin', () => {
  it('gets both installation permissions and is signed in', async () => {
    const w = await withAdmin();
    expect(listUsers(w.accounts, w.admin.caller)).toMatchObject([{ email: 'ada@example.com', status: 'active' }]);
    expect(readSettings(w.accounts, w.admin.caller).trashDays).toBe(30);
    expect(isOpen(w, w.admin)).toBe(true);
    expect(auditOf(w, 'setup')).toMatchObject([{ userId: w.admin.id, details: { result: 'done' } }]);
  });
  it('is one person, also when two try at the same moment', async () => {
    const w = world();
    const code = prepareSetup(w.accounts) ?? '';
    const results = await Promise.allSettled([setup(w.accounts, input(code)), setup(w.accounts, input(code, 'ben@example.com'))]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((one) => one.status === 'rejected')).toMatchObject({ reason: { code: 'notFound' } });
    expect(w.accounts.data.users.list()).toHaveLength(1);
    expect(w.db.prepare("SELECT count(*) AS n FROM separate_grants WHERE scope_level = 'installation'").get()).toEqual({ n: 2 });
  });
  it('closes the setup for good', async () => {
    const w = world();
    expect(setupState(w.accounts)).toEqual({ needed: true });
    const code = prepareSetup(w.accounts) ?? '';
    await setup(w.accounts, input(code));
    expect(setupState(w.accounts)).toEqual({ needed: false });
    expect(prepareSetup(w.accounts)).toBeNull();
    for (const again of [code, 'sharetable_setup_wrong']) expect(await codeOf(() => setup(w.accounts, input(again, 'eve@example.com')))).toBe('notFound');
  });
  it('needs the code of the last start, which is stored as a hash', async () => {
    const w = world();
    expect(await codeOf(() => setup(w.accounts, input('sharetable_setup_before_any_start')))).toBe('notFound');
    const old = prepareSetup(w.accounts) ?? '';
    const code = prepareSetup(w.accounts) ?? '';
    expect(await codeOf(() => setup(w.accounts, input(old)))).toBe('invalidValue');
    expect(auditOf(w, 'setup')[0]).toMatchObject({ userId: null, details: { result: 'failed', reason: 'code' } });
    expect(JSON.stringify(w.db.prepare('SELECT * FROM setup').get())).not.toContain(code);
    expect(await codeOf(() => setup(w.accounts, input(code)))).toBe('none');
  });
  it('keeps the code when the password is refused', async () => {
    const w = world();
    const code = prepareSetup(w.accounts) ?? '';
    expect(await codeOf(() => setup(w.accounts, { ...input(code), password: 'password1234' }))).toBe('invalidValue');
    expect(await codeOf(() => setup(w.accounts, input(code)))).toBe('none');
  });
  it('agrees with the request schema about the shortest password', () => {
    const fits = (length: number) => accountRoutes.changePassword.body.safeParse({ password: 'x'.repeat(length) }).success;
    expect([fits(PASSWORD_MIN - 1), fits(PASSWORD_MIN)]).toEqual([false, true]);
  });
});
