import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@sharetable/shared';
import { cleanUp, confirmPassword, createResetLink, resetPassword, resolveSession, signIn, updateUser } from '../../src/accounts/index.ts';
import { addressKey } from '../../src/accounts/addresses.ts';
import { DAY, HOME, MINUTE, OTHER_PASSWORD, PASSWORD, SECOND, add, auditOf, codeOf, tryAs, withAdmin, world } from './world.ts';
import type { World } from './world.ts';

const hashed = vi.hoisted(() => ({ costs: [] as string[] }));
vi.mock('node:crypto', async (original) => {
  const real = await original<typeof import('node:crypto')>();
  const argon2: typeof real.argon2 = (algorithm, parameters, callback) => {
    hashed.costs.push(`${algorithm} ${parameters.memory} ${parameters.passes} ${parameters.parallelism}`);
    real.argon2(algorithm, parameters, callback);
  };
  return { ...real, argon2 };
});

const wrong = { password: OTHER_PASSWORD };
/** Tries until the slow-down says wait. Returns how many got through. */
async function guess(w: World, email: string, more: Parameters<typeof tryAs>[1] = {}): Promise<number> {
  for (let n = 0; ; n += 1) if (await codeOf(() => signIn(w.accounts, tryAs(email, { ...wrong, ...more }))) === 'tooManyRequests') return n;
}
const waitOf = async (work: () => Promise<unknown>) => { try { await work(); return 0; } catch (error) { return (error as AppError).retryAfter ?? 0; } };

describe('sign-in', () => {
  it('gives the same answer and does the same work for unknown address, wrong password and suspended account', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    updateUser(w.accounts, w.admin.caller, cleo.id, { suspended: true });
    const answers = [];
    for (const input of [tryAs('nobody@example.com'), tryAs(ben.email, wrong), tryAs(cleo.email), tryAs(cleo.email, wrong)]) {
      hashed.costs = [];
      const error = await signIn(w.accounts, input).catch((one: unknown) => one as AppError);
      answers.push(JSON.stringify([error instanceof AppError && [error.code, error.message, error.path, error.retryAfter], hashed.costs]));
    }
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toContain('argon2id 8 1 1');
    expect(auditOf(w, 'signIn').slice(0, 4).map((entry) => [entry.userId, entry.targetId, entry.details['reason']]).reverse())
      .toEqual([[null, null, 'unknownAddress'], [null, ben.id, 'password'], [null, cleo.id, 'suspended'], [null, cleo.id, 'password']]);
  });
  it('does not care about capital letters in the address and replaces the session of the browser', async () => {
    const w = await withAdmin();
    const first = await signIn(w.accounts, tryAs('Ada@Example.com '));
    const second = await signIn(w.accounts, tryAs('ada@example.com', { oldSecret: first.secret }));
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(w.accounts.data.sessions.byId(first.sessionId)).toBeNull();
  });
  it('refuses someone who is suspended while the password is checked', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const entering = signIn(w.accounts, tryAs(ben.email));
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: true });
    expect(await codeOf(() => entering)).toBe('notSignedIn');
    expect(w.accounts.data.sessions.ofUser(ben.id)).toEqual([]);
  });
});

describe('slow-down of sign-in', () => {
  it('waits longer each time, for unknown addresses too, and lets the right password in after the wait', async () => {
    const w = await withAdmin();
    for (const email of [w.admin.email, 'nobody@example.com']) {
      expect(await guess(w, email)).toBe(5);
      const waits = [];
      for (let n = 0; n < 4; n += 1) {
        const wait = await waitOf(() => signIn(w.accounts, tryAs(email)));
        waits.push(wait);
        w.wait(wait * SECOND);
        await codeOf(() => signIn(w.accounts, tryAs(email, wrong)));
      }
      expect(waits).toEqual([5, 10, 20, 40]);
    }
    w.wait(15 * MINUTE);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe('none');
  });
  it('forgets typing mistakes after a success', async () => {
    const w = await withAdmin();
    for (let round = 0; round < 5; round += 1) {
      for (let n = 0; n < 4; n += 1) expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, wrong)))).toBe('notSignedIn');
      expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe(round < 4 ? 'none' : 'tooManyRequests');
    }
    // The last refusal is the counter of the address, which a success does not clear.
    w.wait(MINUTE);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe('none');
  });
  it('counts tries that run at the same time', async () => {
    const w = await withAdmin();
    const results = await Promise.all(Array.from({ length: 40 }, () => codeOf(() => signIn(w.accounts, tryAs(w.admin.email, wrong)))));
    expect(results.filter((one) => one === 'notSignedIn')).toHaveLength(5);
  });
  it('never waits more than 15 minutes and never blocks the account from elsewhere for more than one', async () => {
    const w = await withAdmin();
    for (let n = 0; n < 40; n += 1) {
      await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, wrong)));
      w.wait((await waitOf(() => signIn(w.accounts, tryAs(w.admin.email, wrong)))) * SECOND);
    }
    await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, wrong)));
    expect(await waitOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe(15 * 60);
    expect(await waitOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: '10.0.0.9' })))).toBeLessThanOrEqual(60);
    w.wait(MINUTE);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: '10.0.0.9' })))).toBe('none');
  });
  it('lets a known browser in while someone at the same address guesses', async () => {
    const w = await withAdmin();
    const { deviceSecret } = await signIn(w.accounts, tryAs(w.admin.email));
    await guess(w, w.admin.email);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe('tooManyRequests');
    const again = await signIn(w.accounts, tryAs(w.admin.email, { deviceSecret }));
    expect(again.deviceSecret).toBe(deviceSecret);
    expect(await guess(w, w.admin.email, { deviceSecret })).toBe(5);
    expect(await codeOf(() => signIn(w.accounts, tryAs('ben@example.com', { deviceSecret })))).not.toBe('none');
  });
  it('slows down one address that tries many accounts, and an own account does not reset that', async () => {
    const w = await withAdmin();
    let tried = 0;
    while (await codeOf(() => signIn(w.accounts, tryAs(`someone${tried}@example.com`, wrong))) !== 'tooManyRequests') {
      tried += 1;
      if (tried === 10) await signIn(w.accounts, tryAs(w.admin.email));
    }
    expect(tried).toBe(20);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: '10.0.0.9' })))).toBe('none');
  });
  it('one address does not block its IPv6 network, many together only for a minute', { timeout: 30_000 }, async () => {
    const w = await withAdmin();
    const from = (n: number) => `fd00:1:2:3::${n.toString(16)}`;
    for (let n = 0; n < 60; n += 1) await codeOf(() => signIn(w.accounts, tryAs(`x${n}@example.com`, { ...wrong, address: from(1) })));
    expect(await codeOf(() => signIn(w.accounts, tryAs('x@example.com', { ...wrong, address: from(1) })))).toBe('tooManyRequests');
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: from(2) })))).toBe('none');
    for (let n = 3; n < 400; n += 1) await codeOf(() => signIn(w.accounts, tryAs(`x${n}@example.com`, { ...wrong, address: from(n) })));
    for (let n = 400; n < 410; n += 1) {
      const input = tryAs(`x${n}@example.com`, { ...wrong, address: from(n) });
      w.wait((await waitOf(() => signIn(w.accounts, input))) * SECOND);
      await codeOf(() => signIn(w.accounts, input));
    }
    expect(await waitOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: from(500) })))).toBe(60);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: 'fd00:1:2:4::1' })))).toBe('none');
    w.wait(MINUTE);
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: from(500) })))).toBe('none');
  });
  it('the first five failures of an address do not shut it out, however many strangers fill the counter of the account', async () => {
    const w = await withAdmin();
    let round = 0;
    const attack = async () => { round += 1; expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { ...wrong, address: `10.1.${round}.1` })))).toBe('notSignedIn'); };
    for (let n = 0; n < 40; n += 1) await attack();
    const mine = (more = {}) => codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: '10.9.9.9', ...more })));
    for (let hour = 0; hour < 5; hour += 1) {
      expect(await mine(hour < 4 ? wrong : {}), `hour ${hour}`).toBe(hour < 4 ? 'notSignedIn' : 'none');
      for (let n = 0; n < 3; n += 1) { w.wait(20 * MINUTE); await attack(); }
    }
    // The right password gave all five back.
    for (let n = 0; n < 4; n += 1) expect(await mine(wrong)).toBe('notSignedIn');
    expect(await mine()).toBe('none');
    for (let n = 0; n < 5; n += 1) expect(await mine(wrong)).toBe('notSignedIn');
    w.wait(30 * SECOND);
    await attack();
    // The own wait of 5 seconds is over, but now it shares the one of the account.
    expect(await waitOf(() => signIn(w.accounts, tryAs(w.admin.email, { address: '10.9.9.9' })))).toBe(60);
  });
  it('many addresses together get five tries each, and then one per minute for all', async () => {
    const w = await withAdmin();
    const through = async (address: string) => await codeOf(() => signIn(w.accounts, tryAs(w.admin.email, { ...wrong, address }))) === 'notSignedIn';
    let guesses = 0;
    for (let minute = 0; minute < 60; minute += 1) {
      for (let n = 0; n < 20; n += 1) while (await through(`10.2.0.${n}`)) guesses += 1;
      w.wait(MINUTE);
    }
    expect(guesses).toBeGreaterThanOrEqual(100);
    expect(guesses).toBeLessThanOrEqual(20 * 5 + 60);
  });
  it('is forgotten after a reset link and after a day', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    await guess(w, ben.email);
    await resetPassword(w.accounts, { secret: createResetLink(w.accounts, w.admin.caller, ben.id).secret, password: OTHER_PASSWORD, address: HOME });
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email, wrong)))).toBe('none');
    await guess(w, 'nobody@example.com');
    w.wait(DAY);
    expect(await guess(w, 'nobody@example.com')).toBe(5);
    w.wait(2 * DAY);
    cleanUp(w.accounts);
    expect(w.db.prepare('SELECT count(*) AS n FROM rate_limits').get()).toEqual({ n: 0 });
  });
  it('survives a restart', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sharetable-'));
    try {
      const file = join(folder, 'test.db');
      const before = await withAdmin(world(file));
      await guess(before, before.admin.email);
      before.db.close();
      const after = world(file);
      expect(await codeOf(() => signIn(after.accounts, tryAs('ada@example.com')))).toBe('tooManyRequests');
      after.db.close();
    } finally { rmSync(folder, { recursive: true, force: true }); }
  });
  it('one address has one key however it is written, and IPv6 also one for its network', () => {
    expect(addressKey('2001:db8:1:2::1')).toEqual({ own: '2001:db8:1:2:0:0:0:1', network: '2001:db8:1:2::/64' });
    expect(addressKey('2001:0DB8:1:2:0:0:0:0001')).toEqual(addressKey('2001:db8:1:2::1'));
    expect(addressKey('2001:db8:1:2:aaaa::1').network).toBe(addressKey('2001:DB8:1:2:bbbb:cccc:dddd:eeee').network);
    expect(addressKey('2001:db8:1:3::1').network).not.toBe(addressKey('2001:db8:1:2::1').network);
    for (const text of ['192.168.1.20', '::ffff:192.168.1.20', '::FFFF:c0a8:114']) expect(addressKey(text), text).toEqual({ own: '192.168.1.20', network: null });
    expect(addressKey('fe80::1%eth0')).toEqual({ own: 'fe80:0:0:0:0:0:0:1', network: 'fe80:0:0:0::/64' });
  });
});

describe('entering the password again', () => {
  it('counts for 10 minutes and gives the session a new secret', async () => {
    const w = await withAdmin();
    const { own } = w.admin;
    const confirmed = (secret: string) => resolveSession(w.accounts, secret)?.confirmed;
    expect(confirmed(w.admin.session.secret)).toBe(true);
    w.wait(10 * MINUTE);
    expect(confirmed(w.admin.session.secret)).toBe(false);
    expect(await codeOf(() => confirmPassword(w.accounts, own, OTHER_PASSWORD))).toBe('passwordNeeded');
    const renewed = await confirmPassword(w.accounts, own, PASSWORD);
    expect(renewed.sessionId).toBe(own.sessionId);
    expect(renewed.secret).not.toBe(w.admin.session.secret);
    expect(confirmed(renewed.secret)).toBe(true);
  });
  it('is slowed down per session, so a stolen one cannot guess', async () => {
    const w = await withAdmin();
    for (let n = 0; n < 5; n += 1) await codeOf(() => confirmPassword(w.accounts, w.admin.own, OTHER_PASSWORD));
    expect(await codeOf(() => confirmPassword(w.accounts, w.admin.own, PASSWORD))).toBe('tooManyRequests');
    expect(await codeOf(() => signIn(w.accounts, tryAs(w.admin.email)))).toBe('none');
  });
});
