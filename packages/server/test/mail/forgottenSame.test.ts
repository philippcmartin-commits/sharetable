import { describe, expect, it } from 'vitest';
import { MOST_ASKED } from '../../src/mail/asked.ts';
import { linkOffice } from './linkOffice.ts';
import { MINUTE } from './office.ts';

const median = (times: number[]): number => times.sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? NaN;
const everybody = ['ben', 'nobody', 'away', 'gone', 'cleo', 'boss', 'often'];

/** One of each: with a password, unknown, suspended, removed, without a password, managing users, and one who has had a mail this hour. */
async function crowd() {
  const o = await linkOffice();
  await o.person('Cleo', '');
  o.accounts.data.holders.grantInstallation(await o.person('Boss'), 'users.manage', 't');
  await o.person('Often');
  await o.must(o.ada, 'PATCH', `/users/${await o.person('Away')}`, { suspended: true });
  await o.must(o.ada, 'DELETE', `/users/${await o.person('Gone')}`);
  await o.forget('often@example.com');
  return o;
}

describe('what a stranger learns by asking for a new password', () => {
  it('the answer is the same for everybody, down to its headers', async () => {
    const o = await crowd();
    const answers = await Promise.all(everybody.map(async (name) => {
      const reply = await fetch(`${o.running.url}/api/v1/password/forgotten`, { method: 'POST', headers: { origin: o.running.url, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${name}@example.com` }) });
      const headers = [...reply.headers].filter(([name_]) => !/^(date|x-request-id|request-id)$/.test(name_));
      return JSON.stringify([reply.status, await reply.text(), headers]);
    }));
    expect(new Set(answers).size, [...new Set(answers)].join('\n')).toBe(1);
    expect(answers[0]).toMatch(/^\[200/);
  });
  it('nothing is looked up, written or sent before the answer', async () => {
    const o = await crowd();
    const before = o.stored();
    for (const name of everybody) expect((await o.ask(`${name}@example.com`)).status).toBe(200);
    expect(o.stored()).toBe(before);
    await o.after();
    expect(o.audit()).toHaveLength(everybody.length + 1);
    expect(o.fake.taken.slice(1).map(({ to }) => to).sort()).toEqual(['ben@example.com', 'boss@example.com', 'cleo@example.com']);
  });
  it('the answer takes the same time, also if finding an account took long', async () => {
    const o = await crowd();
    const { users } = o.accounts.data;
    const find = users.byEmail;
    // So slow that no noise could hide it.
    users.byEmail = (email) => { const user = find(email); if (user) { const end = performance.now() + 25; while (performance.now() < end); } return user; };
    const times: Record<string, number[]> = {};
    for (let turn = 0; turn < 15; turn += 1) {
      for (const name of everybody) {
        const start = performance.now();
        expect((await o.ask(`${name}@example.com`)).status).toBe(200);
        (times[name] ??= []).push(performance.now() - start);
      }
      // Their own limit for requests, not the one that is meant here.
      o.pass(MINUTE);
    }
    const medians = Object.values(times).map(median);
    expect(Math.max(...medians) - Math.min(...medians), JSON.stringify(medians)).toBeLessThan(10);
  });
  it('a flood can’t fill the memory', async () => {
    const o = await linkOffice();
    const { asked } = o.running.parts;
    for (let turn = 0; turn < MOST_ASKED + 50; turn += 1) asked.add({ email: `no${turn}@example.com`, address: `198.51.${Math.floor(turn / 200)}.${(turn % 200) + 1}` });
    asked.look();
    expect(o.accounts.data.audit.read({ action: 'askNewPassword' }, 2000).length).toBeLessThanOrEqual(MOST_ASKED);
    asked.look();
  });
  it('the mail comes by itself a few seconds later', async () => {
    const o = await linkOffice();
    const start = performance.now();
    await o.ask('ben@example.com');
    await expect.poll(() => o.fake.taken.length, { timeout: 6000, interval: 50 }).toBe(1);
    expect(performance.now() - start).toBeGreaterThan(900);
  });
});
