import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  confirmPassword, createResetLink, finishTotp, removeSecondFactor, removeTotp, resetPassword, resolveSession, sessionInfo, signIn, startTotp, updateSettings,
} from '../../src/accounts/index.ts';
import { decrypt, encrypt } from '../../src/accounts/encryption.ts';
import { base32, matchingStep, stepAt, totpCode } from '../../src/accounts/totp.ts';
import { HOME, MINUTE, OTHER_PASSWORD, PASSWORD, SECOND, add, auditOf, codeOf, fromBase32, grantInstallation, isOpen, tryAs, withAdmin } from './world.ts';
import type { Person, World } from './world.ts';

/** Sets up an authenticator app and returns it as a function that shows the code of now, or some steps away. */
async function withApp(w: World, someone: Person) {
  const secret = fromBase32(startTotp(w.accounts, someone.own).secret);
  const show = (steps = 0) => totpCode(secret, stepAt(w.accounts.clock()) + steps);
  const { recoveryCodes, session } = finishTotp(w.accounts, someone.own, show());
  w.wait(30 * SECOND);
  return { show, recoveryCodes, session };
}
const enter = (w: World, someone: Person, code?: string) => codeOf(() => signIn(w.accounts, tryAs(someone.email, { code })));

describe('TOTP', () => {
  const seed = '12345678901234567890';
  const secrets = { sha1: seed, sha256: seed.repeat(2).slice(0, 32), sha512: seed.repeat(4).slice(0, 64) };
  // RFC 6238, appendix B.
  it.each([
    [59, '94287082', '46119246', '90693936'], [1111111109, '07081804', '68084774', '25091201'], [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'], [2000000000, '69279037', '90698825', '38618901'], [20000000000, '65353130', '77737706', '47863826'],
  ])('gives the codes of the RFC at second %i', (second, ...codes) => {
    const step = stepAt(new Date(second * 1000));
    expect((['sha1', 'sha256', 'sha512'] as const).map((algorithm) => totpCode(Buffer.from(secrets[algorithm]), step, 8, algorithm))).toEqual(codes);
    expect(totpCode(Buffer.from(seed), step)).toBe(codes[0]?.slice(2));
  });
  it('accepts one step before and after, not two', () => {
    const [secret, now] = [randomBytes(20), new Date('2026-12-25T10:00:00Z')];
    const found = [-2, -1, 0, 1, 2].map((offset) => matchingStep(secret, totpCode(secret, stepAt(now) + offset), now));
    expect(found).toEqual([null, stepAt(now) - 1, stepAt(now), stepAt(now) + 1, null]);
    expect(matchingStep(secret, '', now)).toBeNull();
  });
  it('writes base32 like RFC 4648', () => {
    expect(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'].map((text) => base32(Buffer.from(text)))).toEqual(['', 'MY', 'MZXQ', 'MZXW6', 'MZXW6YQ', 'MZXW6YTB', 'MZXW6YTBOI']);
  });
});

describe('encryption', () => {
  it('opens only with the same key and purpose, unchanged', () => {
    const key = randomBytes(32);
    const stored = encrypt(key, 'totp:a', 'hidden');
    expect(decrypt(key, 'totp:a', stored)).toBe('hidden');
    expect(encrypt(key, 'totp:a', 'hidden')).not.toBe(stored);
    const parts = stored.split('.');
    const changed = [...parts.slice(0, 3), Buffer.from('hiddem').toString('base64url')].join('.');
    expect(() => decrypt(randomBytes(32), 'totp:a', stored)).toThrow();
    expect(() => decrypt(key, 'totp:b', stored)).toThrow();
    expect(() => decrypt(key, 'totp:a', changed)).toThrow();
    expect(() => decrypt(key, 'totp:a', 'hidden')).toThrow('unknown form');
  });
});

describe('second factor', () => {
  it('is asked for only after the right password, and each code works once', async () => {
    const w = await withAdmin();
    const app = await withApp(w, w.admin);
    expect(await enter(w, w.admin)).toBe('secondFactorNeeded');
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { password: OTHER_PASSWORD, code: app.show() })))).toBe('notSignedIn');
    const code = app.show();
    expect(await enter(w, w.admin, `${code.slice(0, 3)} ${code.slice(3)}`)).toBe('none');
    expect(await enter(w, w.admin, code)).toBe('secondFactorNeeded');
    expect(await enter(w, w.admin, app.show(-1))).toBe('secondFactorNeeded');
    w.wait(30 * SECOND);
    expect(await enter(w, w.admin, app.show())).toBe('none');
  });
  it('lets one of two people in who use a code at the same moment', async () => {
    const w = await withAdmin();
    const app = await withApp(w, w.admin);
    const results = await Promise.all([enter(w, w.admin, app.show()), enter(w, w.admin, app.show())]);
    expect(results.sort()).toEqual(['none', 'secondFactorNeeded']);
  });
  it('does not accept the code of the setup for signing in', async () => {
    const w = await withAdmin();
    const secret = fromBase32(startTotp(w.accounts, w.admin.own).secret);
    const code = totpCode(secret, stepAt(w.accounts.clock()));
    finishTotp(w.accounts, w.admin.own, code);
    expect(await enter(w, w.admin, code)).toBe('secondFactorNeeded');
  });
  it('gives 10 recovery codes that work once, however they are typed', async () => {
    const w = await withAdmin();
    const { recoveryCodes } = await withApp(w, w.admin);
    expect(new Set(recoveryCodes).size).toBe(10);
    const [first = '', second = ''] = recoveryCodes;
    expect(first).toMatch(/^([A-Z2-7]{6}-){3}[A-Z2-7]{6}$/);
    expect(JSON.stringify(w.db.prepare('SELECT * FROM recovery_codes').all())).not.toContain(first.replaceAll('-', ''));
    expect(await enter(w, w.admin, first)).toBe('none');
    expect(await enter(w, w.admin, first)).toBe('secondFactorNeeded');
    const session = await signIn(w.accounts, tryAs(w.admin.email, { code: second.toLowerCase().replaceAll('-', ' ') }));
    const resolved = resolveSession(w.accounts, session.secret);
    expect(resolved && sessionInfo(w.accounts, resolved)).toMatchObject({ secondFactor: true, recoveryCodesLeft: 8 });
  });
  it('slows down guessing codes, also from many addresses, but not for a known browser', async () => {
    const w = await withAdmin();
    const app = await withApp(w, w.admin);
    const { deviceSecret } = await signIn(w.accounts, tryAs(w.admin.email, { code: app.show() }));
    w.wait(30 * SECOND);
    const from = (n: number, code: string) => codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { code, address: `10.0.0.${n}` })));
    for (let n = 1; n <= 5; n += 1) expect(await from(n, 'AAAAAA')).toBe('secondFactorNeeded');
    expect(await from(6, app.show())).toBe('tooManyRequests');
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { code: app.show(), deviceSecret })))).toBe('none');
    w.wait(30 * SECOND);
    expect(await from(6, app.show())).toBe('none');
  });
  it('is needed to confirm the password, and changing it ends other sessions', async () => {
    const w = await withAdmin();
    const other = await signIn(w.accounts, tryAs(w.admin.email));
    const app = await withApp(w, w.admin);
    expect([isOpen(w, { session: other }), isOpen(w, w.admin), isOpen(w, app)]).toEqual([false, false, true]);
    expect(await codeOf(() => confirmPassword(w.accounts, w.admin.own, PASSWORD))).toBe('secondFactorNeeded');
    expect(await codeOf(() => confirmPassword(w.accounts, w.admin.own, PASSWORD, app.show()))).toBe('none');
    removeTotp(w.accounts, w.admin.own);
    expect(await enter(w, w.admin)).toBe('none');
    expect(auditOf(w, 'totpOn').concat(auditOf(w, 'totpOff'))).toHaveLength(2);
  });
  it('keeps the old app until a new one is confirmed', async () => {
    const w = await withAdmin();
    const app = await withApp(w, w.admin);
    startTotp(w.accounts, w.admin.own);
    expect(await codeOf(() => finishTotp(w.accounts, w.admin.own, app.show()))).toBe('invalidValue');
    expect(await enter(w, w.admin, app.show())).toBe('none');
  });
  it('stays on after a reset link', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const app = await withApp(w, ben);
    await resetPassword(w.accounts, { secret: createResetLink(w.accounts, w.admin.caller, ben.id).secret, password: OTHER_PASSWORD, address: HOME });
    const input = tryAs(ben.email, { password: OTHER_PASSWORD });
    expect(await codeOf(() => signIn(w.accounts, input))).toBe('secondFactorNeeded');
    expect(await codeOf(() => signIn(w.accounts, { ...input, code: app.show() }))).toBe('none');
  });
  it('is removed by a user manager who has the rights of the person, and signs them out', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const app = await withApp(w, ben);
    w.rule.exceeds = (change) => change.kind === 'account' && change.action === 'removeSecondFactor';
    expect(await codeOf(() => removeSecondFactor(w.accounts, w.admin.caller, ben.id))).toBe('notAllowed');
    expect(await codeOf(() => removeSecondFactor(w.accounts, ben.caller, w.admin.id))).toBe('notAllowed');
    w.rule.exceeds = () => false;
    removeSecondFactor(w.accounts, w.admin.caller, ben.id);
    expect(isOpen(w, app)).toBe(false);
    expect(await enter(w, ben)).toBe('none');
  });
});

describe('second factor required for everyone', () => {
  it('leaves only the setup open until it is done', async () => {
    const w = await withAdmin();
    updateSettings(w.accounts, w.admin.caller, { requireSecondFactor: true });
    const limited = resolveSession(w.accounts, w.admin.session.secret);
    expect(limited?.kind).toBe('totpSetup');
    expect(limited).not.toHaveProperty('actor');
    const session = await signIn(w.accounts, tryAs(w.admin.email));
    const resolved = resolveSession(w.accounts, session.secret);
    expect(resolved && sessionInfo(w.accounts, resolved)).toMatchObject({ mustSetUpTotp: true, canManageUsers: false });
    const own = { userId: session.userId, sessionId: session.sessionId, address: HOME };
    const app = await withApp(w, { ...w.admin, own });
    expect(resolveSession(w.accounts, session.secret)).toBeNull();
    expect(resolveSession(w.accounts, app.session.secret)?.kind).toBe('full');
    expect(await codeOf(() => removeTotp(w.accounts, own))).toBe('conflict');
  });
  it('needs a started setup in the same session', async () => {
    const w = await withAdmin();
    startTotp(w.accounts, w.admin.own);
    const other = await signIn(w.accounts, tryAs(w.admin.email));
    w.wait(MINUTE);
    expect(await codeOf(() => finishTotp(w.accounts, { userId: other.userId, sessionId: other.sessionId, address: HOME }, '123456'))).toBe('conflict');
  });
});

describe('on the internet', () => {
  const put = (w: World, door: object): void => { w.db.prepare("INSERT OR REPLACE INTO network (id, door, names) VALUES (1, ?, NULL)").run(JSON.stringify(door)); };
  const proxy = { kind: 'proxy', port: 4343, address: 'https://app.example.com', from: null, before: null };
  it('whoever manages the installation needs one, also who becomes it later, and nobody else', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'ben'), await add(w, 'cleo')];
    const app = await withApp(w, w.admin);
    put(w, { ...proxy, internet: { instead: null } });
    const own = { userId: w.admin.id, sessionId: app.session.sessionId, address: HOME };
    expect(await codeOf(() => removeTotp(w.accounts, own))).toBe('conflict');
    expect(resolveSession(w.accounts, ben.session.secret)?.kind).toBe('full');
    grantInstallation(w, ben.id, 'users.manage');
    expect([ben, cleo].map((one) => resolveSession(w.accounts, one.session.secret)?.kind)).toEqual(['totpSetup', 'full']);
    // Another program in front, which an admin has set up by hand, is their own business.
    put(w, proxy);
    expect(resolveSession(w.accounts, ben.session.secret)?.kind).toBe('full');
    expect(await codeOf(() => removeTotp(w.accounts, own))).toBe('none');
  });
});
