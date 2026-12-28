import { describe, expect, it } from 'vitest';
import { REQUESTS_PER_MINUTE, RequestCounter } from '../../src/http/limits.ts';
import { auditOf } from '../accounts/world.ts';
import { site } from '../handlers/client.ts';
import type { Site } from '../handlers/client.ts';

const headers = { host: 'localhost:4300', origin: 'http://localhost:4300', 'content-type': 'application/json' };
const post = (s: Site, payload: string, remoteAddress = '10.0.0.1') =>
  s.app.inject({ method: 'POST', url: '/api/v1/session', headers, payload, remoteAddress }).then((answer) => answer.statusCode);
const look = (s: Site, remoteAddress: string) =>
  s.app.inject({ method: 'GET', url: '/api/v1/setup', headers: { host: headers.host }, remoteAddress }).then((answer) => answer.statusCode);

describe('requests of strangers', () => {
  it('are counted before the body is read, so a broken one counts too', async () => {
    const s = await site();
    for (let n = 0; n < REQUESTS_PER_MINUTE.public.address; n += 1) expect(await post(s, '{broken')).toBe(400);
    // Too large as well: the counter answers first.
    expect([await post(s, '{broken'), await post(s, 'x'.repeat(1_000_000))]).toEqual([429, 429]);
    expect(await post(s, '{broken', '10.0.0.2')).toBe(400);
    s.w.wait(60_000);
    expect(await post(s, '{broken')).toBe(400);
    expect(auditOf(s.w, 'signIn')).toEqual([]);
  });
  it('may only be small', async () => {
    const s = await site();
    expect(await post(s, JSON.stringify({ email: 'a@example.com', password: 'x', more: 'y'.repeat(20_000) }))).toBe(413);
    const longest = { secret: 'x'.repeat(200), name: '\u{1F600}'.repeat(60), password: '\u{1F600}'.repeat(100) };
    const answer = await s.app.inject({ method: 'POST', url: '/api/v1/invites/accept', headers, payload: JSON.stringify(longest) });
    // Read and checked: there is no such invite.
    expect(answer.json().error.code).toBe('notFound');
  });
  it('count per address, and an IPv6 network has its own, higher limit', async () => {
    const s = await site();
    const { address, network } = REQUESTS_PER_MINUTE.public;
    for (let n = 0; n < address; n += 1) await look(s, 'fe80::1%eth0');
    expect([await look(s, 'fe80::1%eth0'), await look(s, 'fe80:0:0:0::1%eth0'), await look(s, 'fe80::2%eth0')]).toEqual([429, 429, 200]);
    for (let n = 0; n < network; n += 1) await look(s, `2001:db8::${(n + 1).toString(16)}`);
    expect([await look(s, '2001:db8::ffff'), await look(s, '2001:db8:0:1::1')]).toEqual([429, 200]);
    // What is refused for one address does not use up the limit of its network.
    for (let n = 0; n < network; n += 1) await look(s, '2001:db8:0:2::1');
    expect(await look(s, '2001:db8:0:2::2')).toBe(200);
  });
});

describe('the counter', () => {
  it('stays fast with very many addresses', () => {
    const counter = new RequestCounter();
    const started = performance.now();
    for (let n = 0; n < 40_000; n += 1) counter.take([{ key: `a${n}`, perMinute: 5 }], 1000);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
