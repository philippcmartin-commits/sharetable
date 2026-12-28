import { newId } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import {
  AUDIT_PAGE, acceptInvite, changePassword, confirmPassword, createResetCodeOnServer, createResetLink, createToken, currentSettings, finishTotp, inviteUser, listTokens, readAudit,
  readSettings, removeToken, resetPassword, resolveToken, signIn, startTotp, updateSettings, updateUser, writeAudit,
} from '../../src/accounts/index.ts';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { DAY, HOME, HOUR, MINUTE, OTHER_PASSWORD, PASSWORD, SECOND, add, addBase, auditOf, codeOf, fromBase32, tryAs, withAdmin } from './world.ts';
import type { Person, World } from './world.ts';

async function withToken(w: World & { admin: Person }, more: { expiresAt?: string } = {}) {
  const [ben, base] = [await add(w, 'Ben'), addBase(w)];
  for (const permission of ['record.read', 'token.create'] as const) w.allow(ben.id, permission, base);
  return { ben, base, ...createToken(w.accounts, ben.caller, { name: 'Sync', baseIds: [base, base], canWrite: false, ...more }) };
}

describe('API tokens', () => {
  it('are shown once, stored as a hash, and give an actor', async () => {
    const w = await withAdmin();
    const { ben, base, id, secret } = await withToken(w);
    expect(secret).toMatch(/^sharetable_token_[\w-]{43}$/);
    expect(JSON.stringify([w.db.prepare('SELECT * FROM api_tokens').all(), listTokens(w.accounts, ben.own)])).not.toContain(secret);
    expect(resolveToken(w.accounts, secret)).toEqual({ kind: 'token', userId: ben.id, tokenId: id, baseIds: [base], canWrite: false });
    expect(listTokens(w.accounts, ben.own)).toMatchObject([{ id, name: 'Sync', lastUsedAt: '2026-12-25T10:00:00.000Z' }]);
    expect(resolveToken(w.accounts, `${secret}x`)).toBeNull();
    w.db.prepare("UPDATE bases SET deleted_at = 't'").run();
    expect(resolveToken(w.accounts, secret)?.baseIds).toEqual([]);
  });
  it('need token.create in every base, and a hidden base looks like a missing one', async () => {
    const w = await withAdmin();
    const { ben, base } = await withToken(w);
    const make = (...baseIds: (typeof base)[]) => codeOf(() => createToken(w.accounts, ben.caller, { name: 'T', baseIds, canWrite: true }));
    const other = addBase(w);
    expect([await make(base, other), await make(base, newId('base')), await make()]).toEqual(['notFound', 'notFound', 'invalidValue']);
    w.allow(ben.id, 'record.read', other);
    expect(await make(base, other)).toBe('notAllowed');
    expect(listTokens(w.accounts, ben.own)).toHaveLength(1);
    const viewing = { actor: { ...ben.actor, viewingAs: { userId: w.admin.id, baseId: base } }, address: null };
    expect(await codeOf(() => createToken(w.accounts, viewing, { name: 'T', baseIds: [base], canWrite: true }))).toBe('notAllowed');
  });
  it('end on their date', async () => {
    const w = await withAdmin();
    const { secret, ben, base } = await withToken(w, { expiresAt: '2026-12-26T10:00:00Z' });
    w.wait(DAY - 1);
    expect(resolveToken(w.accounts, secret)).not.toBeNull();
    w.wait(1);
    expect(resolveToken(w.accounts, secret)).toBeNull();
    expect(await codeOf(() => createToken(w.accounts, ben.caller, { name: 'T', baseIds: [base], canWrite: true, expiresAt: '2026-12-26T10:00:00Z' }))).toBe('invalidValue');
  });
  it('die with suspension and stay dead after restoring', async () => {
    const w = await withAdmin();
    const { secret, ben } = await withToken(w);
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: true });
    expect(resolveToken(w.accounts, secret)).toBeNull();
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: false });
    expect(resolveToken(w.accounts, secret)).toBeNull();
  });
  it('are removed by their owner only', async () => {
    const w = await withAdmin();
    const { id, secret, ben } = await withToken(w);
    expect(await codeOf(() => removeToken(w.accounts, w.admin.own, id))).toBe('notFound');
    expect(resolveToken(w.accounts, secret)).not.toBeNull();
    removeToken(w.accounts, ben.own, id);
    expect(resolveToken(w.accounts, secret)).toBeNull();
  });
});

describe('settings', () => {
  it('have defaults, are validated and logged with old and new value', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    expect(updateSettings(w.accounts, w.admin.caller, { trashDays: 10, historyDays: 365 }).trashDays).toBe(10);
    expect(auditOf(w, 'updateSettings')[0]?.details).toEqual({ result: 'done', changes: [{ setting: 'trashDays', from: 30, to: 10 }] });
    for (const bad of [{ trashDays: 0 }, { trashDays: 5, unknown: 1 }, { requireSecondFactor: 'yes' }]) expect(await codeOf(() => updateSettings(w.accounts, w.admin.caller, bad))).toBe('invalidValue');
    expect(readSettings(w.accounts, w.admin.caller).trashDays).toBe(10);
    expect(await codeOf(() => readSettings(w.accounts, ben.caller))).toBe('notAllowed');
    expect(await codeOf(() => updateSettings(w.accounts, ben.caller, { trashDays: 5 }))).toBe('notAllowed');
    w.db.prepare("UPDATE settings SET value = '-1' WHERE key = 'trashDays'").run();
    expect(currentSettings(w.accounts).trashDays).toBe(30);
  });
});

describe('audit log', () => {
  it('is read in pages, by person and by action, for user managers only', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    for (let n = 0; n < AUDIT_PAGE + 20; n += 1) writeAudit(w.accounts, { userId: ben.id, action: 'export', details: { n } });
    const first = readAudit(w.accounts, w.admin.caller, { action: 'export' });
    const second = readAudit(w.accounts, w.admin.caller, { action: 'export', before: first.next ?? 0 });
    expect([first.entries.length, second.entries.length, second.next]).toEqual([AUDIT_PAGE, 20, null]);
    expect([...first.entries, ...second.entries].map((entry) => entry.details['n'])).toEqual(Array.from({ length: AUDIT_PAGE + 20 }, (_, n) => AUDIT_PAGE + 19 - n));
    updateUser(w.accounts, w.admin.caller, ben.id, { name: 'Benno' });
    expect(readAudit(w.accounts, w.admin.caller, { userId: ben.id }).entries[0]).toMatchObject({ action: 'updateUser', userId: w.admin.id, targetId: ben.id, address: HOME });
    expect(readAudit(w.accounts, w.admin.caller, { userId: w.admin.id, action: 'export' }).entries).toEqual([]);
    expect(await codeOf(() => readAudit(w.accounts, ben.caller))).toBe('notAllowed');
  });
  it('has at most 60 failures per person and hour, says once that there were more, and never leaves out what was done', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    const fail = (who: Person) => codeOf(() => createResetLink(w.accounts, who.caller, w.admin.id));
    const entriesOf = (who: Person) => w.db.prepare("SELECT action, details ->> 'result' AS result FROM audit_log WHERE user_id = ? AND action <> 'signIn'").all(who.id).map(({ action, result }) => `${action} ${result}`);
    const full = [...Array<string>(60).fill('createResetLink failed'), 'moreFailures failed'];
    for (let n = 0; n < 200; n += 1) expect(await fail(ben)).toBe('notAllowed');
    expect(entriesOf(ben)).toEqual(full);
    await fail(cleo);
    expect(entriesOf(cleo)).toEqual(['createResetLink failed']);
    await changePassword(w.accounts, ben.own, OTHER_PASSWORD);
    expect(entriesOf(ben)).toEqual([...full, 'changePassword done']);
    w.wait(HOUR);
    await fail(ben);
    expect(entriesOf(ben).at(-1)).toBe('createResetLink failed');
  });
  it('counts failures of strangers by address, a whole IPv6 network as one', async () => {
    const w = await withAdmin();
    for (let n = 0; n < 100; n += 1) for (const address of [`2001:db8:1:2::${n.toString(16)}`, '10.0.0.7']) writeAudit(w.accounts, { userId: null, action: 'x', address, details: { result: 'failed' } });
    expect([auditOf(w, 'x').length, auditOf(w, 'moreFailures').length]).toEqual([100, 2]);
    expect(Number(w.db.prepare("SELECT count(*) AS n FROM audit_log WHERE action = 'x'").get()?.['n'])).toBe(120);
  });
  it('takes secrets out even if someone passes them', async () => {
    const w = await withAdmin();
    writeAudit(w.accounts, { userId: null, action: 'x', details: { password: 'a', inner: { newSecret: 'b', list: [`#${w.admin.session.secret}`] }, code: '123456', text: 'ABCDEF-234567-ABCDEF-234567' } });
    writeAudit(w.accounts, { userId: null, action: 'x2', targetId: w.admin.session.secret });
    expect(auditOf(w, 'x2')[0]?.targetId).toBe('[removed]');
    expect(auditOf(w, 'x')[0]?.details).toEqual({ password: '[removed]', inner: { newSecret: '[removed]', list: ['#[removed]'] }, code: '[removed]', text: '[removed]' });
  });
  it('has no secret after everything was used, and neither has any other table', async () => {
    const w = await withAdmin();
    const { secret: token, ben } = await withToken(w);
    const { secret: totp } = startTotp(w.accounts, ben.own);
    const code = () => totpCode(fromBase32(totp), stepAt(w.accounts.clock()));
    const codes = [code()];
    const { recoveryCodes, session } = finishTotp(w.accounts, ben.own, codes[0] ?? '');
    w.wait(MINUTE);
    codes.push(code());
    const confirmed = await confirmPassword(w.accounts, ben.own, PASSWORD, codes[1]);
    await changePassword(w.accounts, ben.own, OTHER_PASSWORD);
    await codeOf(() => signIn(w.accounts, tryAs('typed-into-the-wrong-field', { password: 'mistyped-Password-77' })));
    const again = await signIn(w.accounts, tryAs(ben.email, { password: OTHER_PASSWORD, code: recoveryCodes[0] }));
    const invite = inviteUser(w.accounts, w.admin.caller, { email: 'cleo@example.com', groupIds: [] }).secret;
    const invited = await acceptInvite(w.accounts, { secret: invite, name: 'Cleo', password: PASSWORD, address: HOME });
    const reset = createResetLink(w.accounts, w.admin.caller, ben.id).secret;
    await resetPassword(w.accounts, { secret: reset, password: PASSWORD, address: HOME });
    const onServer = createResetCodeOnServer(w.accounts, ben.email)?.secret ?? '';
    w.wait(SECOND);
    const secrets = [
      PASSWORD, OTHER_PASSWORD, 'mistyped-Password-77', 'typed-into-the-wrong-field', token, totp, fromBase32(totp).toString('base64url'), invite, reset, onServer, again.deviceSecret,
      ...recoveryCodes, ...recoveryCodes.map((one) => one.replaceAll('-', '')), ...[session, confirmed, again, invited].flatMap((one) => [one.secret, one.csrfToken]),
    ];
    const audit = JSON.stringify(w.db.prepare('SELECT * FROM audit_log').all());
    expect(auditOf(w, 'signIn').length).toBeGreaterThan(2);
    expect([...secrets, ...codes].filter((one) => audit.includes(one))).toEqual([]);
    const tables = w.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map((row) => String(row['name']));
    const everything = JSON.stringify(tables.map((name) => w.db.prepare(`SELECT * FROM "${name}"`).all()));
    expect(secrets.filter((one) => one === '' || everything.includes(one))).toEqual([]);
  });
});
