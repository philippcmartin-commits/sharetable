import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { FORGOTTEN_PER_HOUR, noteForgotten } from '../../src/accounts/forgotten.ts';
import { forgottenWay } from '../../src/accounts/ways.ts';
import { OTHER_PASSWORD, PASSWORD, fromBase32 } from '../accounts/world.ts';
import { APP, linkOffice, secretIn } from './linkOffice.ts';
import { MINUTE } from './office.ts';

const HOUR = 60 * MINUTE;
const BEN = 'ben@example.com';

describe('the link', () => {
  it('sets a password once, ends every session, signs nobody in, and a mail says so', async () => {
    const o = await linkOffice();
    await o.forget(` ${BEN.toUpperCase()}`.trim());
    expect(o.last()).toMatchObject({ to: BEN, subject: 'Set a new password for Toastable' });
    const secret = secretIn(o.last(), 'reset');
    expect((await o.ben.send('GET', '/session')).status, 'asking alone changes nothing').toBe(200);
    expect((await o.signIn(BEN, PASSWORD)).status).toBe(200);
    const reply = await o.setPassword(secret, OTHER_PASSWORD);
    expect(reply.status).toBe(200);
    expect(reply.body?.csrfToken).toBeUndefined();
    expect((await o.ben.send('GET', '/session')).body?.user ?? null, 'the old session is over').toBeNull();
    expect((await o.signIn(BEN, PASSWORD)).code).toBe('notSignedIn');
    expect((await o.signIn(BEN, OTHER_PASSWORD)).status).toBe(200);
    expect((await o.setPassword(secret, 'yet another long password')).code, 'a second time').toBe('notFound');
    await o.round();
    expect(o.last()).toMatchObject({ to: BEN, subject: 'Your password for Toastable was changed' });
    expect(o.last()?.text).not.toMatch(/https?:/);
    expect(o.fake.taken).toHaveLength(2);
    expect(o.audit('resetPassword')).toMatchObject([{ result: 'failed' }, { result: 'done', forgotten: true }]);
  });
  it('works for one hour', async () => {
    const o = await linkOffice();
    await o.forget(BEN);
    const secret = secretIn(o.last(), 'reset');
    o.pass(HOUR - 1);
    expect((await o.setPassword(secret, BEN)).code, 'still open, only the password is not good').toBe('invalidValue');
    o.pass(1);
    expect((await o.setPassword(secret, OTHER_PASSWORD)).code).toBe('notFound');
    expect((await o.signIn(BEN, PASSWORD)).status).toBe(200);
  });
  it('only the newest works', async () => {
    const o = await linkOffice();
    await o.forget(BEN);
    const first = secretIn(o.last(), 'reset');
    // The limit is an hour like the link, so only a clock that goes a little differently lets both be there. The rule must not hang on that.
    o.running.parts.store.db.exec("DELETE FROM rate_limits WHERE bucket LIKE 'forgotten:%'");
    await o.forget(BEN);
    const second = secretIn(o.last(), 'reset');
    expect(second).not.toBe(first);
    expect((await o.setPassword(first, OTHER_PASSWORD)).code).toBe('notFound');
    expect((await o.setPassword(second, OTHER_PASSWORD)).status).toBe(200);
  });
  it('is stored nowhere as it is, only as a hash', async () => {
    const o = await linkOffice();
    await o.forget(BEN);
    const secret = secretIn(o.last(), 'reset');
    expect(secret.length).toBeGreaterThan(30);
    expect(o.stored()).toContain(BEN);
    expect(o.stored()).not.toContain(secret);
  });
  it('leaves the second factor on, and it is asked for', async () => {
    const o = await linkOffice();
    const { secret: key } = await o.must(o.ben, 'POST', '/me/totp');
    await o.must(o.ben, 'PUT', '/me/totp', { code: totpCode(fromBase32(key), stepAt(new Date(o.clock.ms))) });
    await o.forget(BEN);
    expect((await o.setPassword(secretIn(o.last(), 'reset'), OTHER_PASSWORD)).status).toBe(200);
    expect((await o.signIn(BEN, OTHER_PASSWORD)).code).toBe('secondFactorNeeded');
  });
  it('leads to the entered address, whatever address the request came to', async () => {
    const o = await linkOffice();
    await o.forget(BEN);
    expect(o.running.url).not.toBe(APP);
    expect(o.last()?.text.match(/https?:\/\/[^/\s]+/g)).toEqual([APP]);
  });
});

describe('who gets none', () => {
  /** From the four powers of decision 027, each alone. */
  const POWERS: Record<string, (o: Awaited<ReturnType<typeof linkOffice>>, id: Id<'user'>) => unknown> = {
    'manages users': (o, id) => o.accounts.data.holders.grantInstallation(id, 'users.manage', 't'),
    'manages settings': (o, id) => o.accounts.data.holders.grantInstallation(id, 'settings.manage', 't'),
    'owns a base': (o, id) => o.must(o.ada, 'PUT', `/bases/${o.baseId}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: o.baseId }, role: 'owner' }),
    async 'gives others access to a base'(o, id) {
      const { id: role } = await o.must(o.ada, 'POST', '/roles', { name: 'Door', rank: 30, permissions: ['record.read', 'access.manage'] });
      await o.must(o.ada, 'PUT', `/bases/${o.baseId}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: o.baseId }, role });
    },
  };
  it.each(Object.keys(POWERS))('whoever %s: the mail names another way', async (what) => {
    const o = await linkOffice();
    const cleo = await o.person('Cleo');
    await POWERS[what]?.(o, cleo);
    await o.forget('cleo@example.com');
    expect(o.last()).toMatchObject({ to: 'cleo@example.com', subject: 'A new password for Toastable' });
    expect(o.last()?.text).toContain('Ask another admin for a link.');
    expect(o.last()?.text).not.toMatch(/https?:|#/);
    expect(o.stored()).not.toContain('"reset"');
    expect(o.audit()).toMatchObject([{ userId: null, targetId: cleo, result: 'done', way: 'askAdmin' }]);
  });
  it('each of the four powers is enough alone, also if a role ever had one without the others', async () => {
    const o = await linkOffice();
    const none = { users: false, settings: false, owner: false, access: false, inside: false };
    const user = o.accounts.data.users.byId(o.benId);
    if (!user) throw new Error('Ben is gone');
    const way = (powers: object) => forgottenWay({ ...o.accounts, powers: () => ({ ...none, ...powers }) }, user);
    expect(way({})).toBe('link');
    // More than interfaces alone is no power.
    expect(way({ inside: true })).toBe('link');
    for (const power of ['users', 'settings', 'owner', 'access']) expect(way({ [power]: true }), power).toBe('askAdmin');
  });
  it.each(Object.keys(POWERS))('a link from before ends for whoever now %s', async (what) => {
    const o = await linkOffice();
    const cleo = await o.person('Cleo');
    await o.forget('cleo@example.com');
    await POWERS[what]?.(o, cleo);
    expect((await o.setPassword(secretIn(o.last(), 'reset'), OTHER_PASSWORD)).code).toBe('notFound');
    expect((await o.signIn('cleo@example.com', PASSWORD)).status).toBe(200);
  });
  it('an account without a password hears how it signs in, and gets no link', async () => {
    const o = await linkOffice();
    const cleo = await o.person('Cleo', '');
    await o.forget('cleo@example.com');
    expect(o.last()).toMatchObject({ to: 'cleo@example.com', subject: 'How you sign in to Toastable' });
    expect(o.last()?.text).not.toContain('#');
    expect(o.stored()).not.toContain('"reset"');
    expect(o.audit()).toMatchObject([{ targetId: cleo, way: 'provider' }]);
  });
  it('unknown, suspended and removed people get no mail, and the log knows why without the typed address', async () => {
    const o = await linkOffice();
    const [away, gone] = [await o.person('Away'), await o.person('Gone')];
    await o.must(o.ada, 'PATCH', `/users/${away}`, { suspended: true });
    await o.must(o.ada, 'DELETE', `/users/${gone}`);
    for (const name of ['nobody', 'away', 'gone']) await o.forget(`${name}@example.com`);
    expect(o.fake.taken).toEqual([]);
    expect(o.audit().map(({ reason }) => reason).sort()).toEqual(['removed', 'suspended', 'unknownAddress']);
    expect(o.stored()).not.toContain('nobody@example.com');
  });
  it('a link ends when the person is suspended, or nobody may have a password any more', async () => {
    const o = await linkOffice();
    const cleo = await o.person('Cleo');
    await o.forget('cleo@example.com');
    await o.forget(BEN);
    const [forCleo, forBen] = o.fake.taken.map((mail) => secretIn(mail, 'reset')) as [string, string];
    await o.must(o.ada, 'PATCH', `/users/${cleo}`, { suspended: true });
    expect((await o.setPassword(forCleo, OTHER_PASSWORD)).code).toBe('notFound');
    await o.must(o.ada, 'DELETE', '/mail-server');
    expect((await o.setPassword(forBen, OTHER_PASSWORD)).code, 'without mails this way is closed').toBe('notFound');
  });
  it('a stranger who asks can’t end a link that an admin made, and a new one of an admin ends all', async () => {
    const o = await linkOffice();
    const first = (await o.must(o.ada, 'POST', `/users/${o.benId}/reset`)).secret;
    await o.forget(BEN);
    const own = secretIn(o.last(), 'reset');
    expect((await o.setPassword(first, BEN)).code).toBe('invalidValue');
    const second = (await o.must(o.ada, 'POST', `/users/${o.benId}/reset`)).secret;
    expect((await o.setPassword(first, OTHER_PASSWORD)).code).toBe('notFound');
    expect((await o.setPassword(own, OTHER_PASSWORD)).code).toBe('notFound');
    expect((await o.setPassword(second, OTHER_PASSWORD)).status).toBe(200);
  });
});

describe('how often', () => {
  it('one mail for an account and hour', async () => {
    const o = await linkOffice();
    await o.forget(BEN); await o.forget(BEN);
    o.pass(HOUR - 1); await o.forget(BEN);
    expect(o.fake.taken).toHaveLength(1);
    expect(o.audit().map(({ result, reason }) => reason ?? result)).toEqual(['mailedThisHour', 'mailedThisHour', 'done']);
    o.pass(1); await o.forget(BEN);
    expect(o.fake.taken).toHaveLength(2);
  });
  it('so many questions from one address of the network, a whole /64 of IPv6 counts as one', async () => {
    const o = await linkOffice();
    for (const places of [() => '203.0.113.5', (turn: number) => `2001:db8:1:2::${turn + 1}`]) {
      for (let turn = 0; turn < FORGOTTEN_PER_HOUR.address; turn += 1) expect(noteForgotten(o.accounts, { email: `no${turn}@example.com`, address: places(turn) })).toBe(false);
      expect(noteForgotten(o.accounts, { email: BEN, address: places(20) })).toBe(false);
      expect(o.audit()[0]).toMatchObject({ reason: 'tooManyFromAddress' });
    }
    expect(noteForgotten(o.accounts, { email: BEN, address: '2001:db8:1:3::1' }), 'from somewhere else').toBe(true);
  });
  it('so many mails for all together; addresses without an account don’t use that up', async () => {
    const o = await linkOffice();
    const from = (turn: number) => `198.51.${Math.floor(turn / 200)}.${(turn % 200) + 1}`;
    let turn = 0;
    for (; turn < FORGOTTEN_PER_HOUR.all + 5; turn += 1) noteForgotten(o.accounts, { email: `no${turn}@example.com`, address: from(turn) });
    for (let one = 0; one < FORGOTTEN_PER_HOUR.all; one += 1, turn += 1) {
      o.accounts.data.users.add({ id: newId('user'), email: `p${one}@example.com`, name: 'P', passwordHash: 'x', createdAt: 't' });
      expect(noteForgotten(o.accounts, { email: `p${one}@example.com`, address: from(turn) })).toBe(true);
    }
    expect(noteForgotten(o.accounts, { email: BEN, address: from(turn) })).toBe(false);
    expect(o.audit()[0]).toMatchObject({ reason: 'tooManyMails' });
    o.pass(HOUR);
    expect(noteForgotten(o.accounts, { email: BEN, address: from(turn) })).toBe(true);
  });
});
