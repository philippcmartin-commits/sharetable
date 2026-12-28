import { describe, expect, it } from 'vitest';
import { HASH_COST, changePassword, createResetCodeOnServer, createResetLink, passwordHasher, resetPassword, signIn, updateUser } from '../../src/accounts/index.ts';
import { COMMON_WORDS } from '../../src/accounts/commonWords.ts';
import { checkNewPassword, isCommon } from '../../src/accounts/passwordRules.ts';
import { CHEAP, HOME, HOUR, OTHER_PASSWORD, PASSWORD, add, codeOf, grantInstallation, isOpen, tryAs, withAdmin } from './world.ts';

describe('password hashes', () => {
  it('uses at least what OWASP recommends', async () => {
    expect(HASH_COST.memoryKib >= 19_456 && HASH_COST.passes >= 2).toBe(true);
    const hasher = passwordHasher();
    const stored = await hasher.hash(PASSWORD);
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=47104,t=2,p=1\$/);
    expect([await hasher.verify(stored, PASSWORD), await hasher.verify(stored, OTHER_PASSWORD)]).toEqual([true, false]);
  });
  it('salts, normalises and has no match for nobody', async () => {
    const hasher = passwordHasher(CHEAP);
    expect(await hasher.hash(PASSWORD)).not.toBe(await hasher.hash(PASSWORD));
    expect(await hasher.verify(await hasher.hash('Übergröße ﬁne 12'), 'U\u0308bergro\u0308ße fine 12')).toBe(true);
    expect(await hasher.verify(null, PASSWORD)).toBe(false);
    await expect(hasher.verify('plain', PASSWORD)).rejects.toThrow('unknown form');
  });
  it('is made again at sign-in when the cost was raised', async () => {
    const w = await withAdmin();
    const before = w.accounts.data.users.byId(w.admin.id)?.passwordHash;
    const raised = { ...w.accounts, passwords: passwordHasher({ ...CHEAP, passes: 2 }) };
    await signIn(raised, tryAs(w.admin.email));
    const after = w.accounts.data.users.byId(w.admin.id)?.passwordHash ?? '';
    expect(before).toContain('t=1');
    expect(after).toContain('t=2');
    expect(await codeOf(() => signIn(raised, tryAs(w.admin.email)))).toBe('none');
    expect(w.accounts.data.users.byId(w.admin.id)?.passwordHash).toBe(after);
  });
  it('refuses work when too many are waiting, and works again afterwards', async () => {
    const hasher = passwordHasher(CHEAP);
    const results = await Promise.allSettled(Array.from({ length: 60 }, () => hasher.hash(PASSWORD)));
    expect(results.filter((one) => one.status === 'rejected')).toHaveLength(8);
    expect(await hasher.verify(await hasher.hash(PASSWORD), PASSWORD)).toBe(true);
  });
});

describe('new passwords', () => {
  it.each([
    'password1234', 'P@ssw0rd2024!', 'Passwort-1234', 'qwertyuiop12', 'Qwertz123456', '1qaz2wsx3edc', '1q2w3e4r5t6z', 'iloveyou2020', 'Sommer2026!!', 'unbelievable',
    'administrator', 'correct horse battery staple', 'aaaaaaaaaaaaaa', 'abcabcabcabc', 'kx!kx!kx!kx!', '123456789012', '19901225199012', 'liverpool1234', 'zyxwvutsrqpo',
    'ＰＡＳＳＷＯＲＤ１２３４', 'monkeydragon', 'welcome.to.berlin', 'ShareTable2026', 'Fußball-Bayern7',
  ])('refuses %s', (password) => { expect(isCommon(password)).toBe(true); });
  it('covers far more than a thousand of them', () => {
    const variants = COMMON_WORDS.flatMap((word) => ['1234', '2026', '123456', '!', ' love'].flatMap((end) => [`${word}${end}`, `${word.toUpperCase()}${word}${end}`]))
      .filter((one) => one.length >= 12);
    expect(new Set(variants).size).toBeGreaterThan(1000);
    expect(variants.filter((one) => !isCommon(one))).toEqual([]);
  });
  it.each([PASSWORD, OTHER_PASSWORD, 'mT7#qLw9!xRz', 'Kranich faltet Papierboote', 'nvkdhwpqmzrt'])('accepts %s', (password) => { expect(isCommon(password)).toBe(false); });
  it('refuses short ones, counted after normalising, and the own name', () => {
    expect(() => checkNewPassword('mT7#qLw9!xR', [])).toThrow('at least 12');
    expect(() => checkNewPassword('e\u0301'.repeat(6) + 'xk7q', [])).toThrow('at least 12');
    expect(() => checkNewPassword('Hildegunde1987', ['hildegunde@example.com'])).toThrow('easy to guess');
    expect(() => checkNewPassword('Hildegunde1987', ['ben@example.com'])).not.toThrow();
  });
});

describe('changing and resetting', () => {
  it('ends all other sessions and open reset links after a change', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const phone = await signIn(w.accounts, tryAs(ben.email));
    const link = createResetLink(w.accounts, w.admin.caller, ben.id);
    const session = await changePassword(w.accounts, ben.own, OTHER_PASSWORD);
    expect([isOpen(w, { session }), isOpen(w, { session: phone })]).toEqual([true, false]);
    expect(await codeOf(() => resetPassword(w.accounts, { secret: link.secret, password: PASSWORD, address: HOME }))).toBe('notFound');
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email)))).toBe('notSignedIn');
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email, { password: OTHER_PASSWORD })))).toBe('none');
  });
  it('does nothing if the session ended while the password was hashed', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const change = changePassword(w.accounts, ben.own, OTHER_PASSWORD);
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: true });
    expect(await codeOf(() => change)).toBe('notSignedIn');
    expect(await w.accounts.passwords.verify(w.accounts.data.users.byId(ben.id)?.passwordHash ?? '', PASSWORD)).toBe(true);
  });
  it('resets once, within an hour, and signs out everywhere', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const reset = (secret: string) => codeOf(() => resetPassword(w.accounts, { secret, password: OTHER_PASSWORD, address: HOME }));
    const late = createResetLink(w.accounts, w.admin.caller, ben.id);
    w.wait(HOUR);
    expect(await reset(late.secret)).toBe('notFound');
    const link = createResetLink(w.accounts, w.admin.caller, ben.id);
    const both = await Promise.all([reset(link.secret), reset(link.secret)]);
    expect(both.sort()).toEqual(['none', 'notFound']);
    expect(await reset(link.secret)).toBe('notFound');
    expect(isOpen(w, ben)).toBe(false);
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email, { password: OTHER_PASSWORD })))).toBe('none');
  });
  it('checks the rights when the link is made and when it is used', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    expect(await codeOf(() => createResetLink(w.accounts, ben.caller, cleo.id))).toBe('notAllowed');
    grantInstallation(w, ben.id, 'users.manage');
    const link = createResetLink(w.accounts, ben.caller, cleo.id);
    w.rule.exceeds = (change) => change.kind === 'account' && change.action === 'resetLink' && change.userId === cleo.id;
    expect(await codeOf(() => createResetLink(w.accounts, ben.caller, cleo.id))).toBe('notAllowed');
    expect(await codeOf(() => resetPassword(w.accounts, { secret: link.secret, password: OTHER_PASSWORD, address: HOME }))).toBe('notFound');
  });
  it('works for an Owner from the server machine', async () => {
    const w = await withAdmin();
    w.rule.exceeds = () => true;
    const link = createResetCodeOnServer(w.accounts, 'ADA@example.com');
    await resetPassword(w.accounts, { secret: link?.secret ?? '', password: OTHER_PASSWORD, address: HOME });
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { password: OTHER_PASSWORD })))).toBe('none');
    expect(createResetCodeOnServer(w.accounts, 'nobody@example.com')).toBeNull();
  });
});
