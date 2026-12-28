import { request } from 'node:http';
import { describe, expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN } from '../app/client.ts';
import { talk } from '../pentest/raw.ts';
import { HOST, SITE, behindProxy, proxyTo, visit } from './proxy.ts';

const own = (headers: Record<string, unknown>): string => String(headers['x-test-visitor'] ?? '203.0.113.1');
const wrong = (time: number) => ({ method: 'POST', body: { email: `nobody${time}@example.com`, password: 'not-the-one-17' } });
const right = { method: 'POST', body: { email: ADMIN.email, password: PASSWORD } };

describe('one program in front', () => {
  it('visitors have limits of their own, whatever they say about themselves', async () => {
    const { port } = await behindProxy();
    const front = await proxyTo(port, own);
    const statuses = [];
    for (let time = 0; time < 62; time += 1) statuses.push((await visit(front, '198.51.100.1', '/api/v1/setup', { headers: { 'x-forwarded-for': `10.0.0.${time}`, forwarded: `for=10.0.1.${time}`, 'x-real-ip': `10.0.2.${time}` } })).status);
    expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
    expect((await visit(front, '198.51.100.2', '/api/v1/setup')).status).toBe(200);
  });
  it('believes no other name of the site, and no other origin', async () => {
    const { port } = await behindProxy();
    const front = await proxyTo(port, own);
    expect((await visit(front, '198.51.100.1', '/api/v1/session', { ...right, headers: { 'x-forwarded-host': 'evil.example', origin: 'https://evil.example' } })).status).toBe(403);
    expect((await visit(front, '198.51.100.1', '/api/v1/setup', { headers: { host: 'evil.example', 'x-forwarded-host': HOST } })).status).toBe(400);
  });
  it('no private answer may be kept by a cache in between, also with an address that ends like a file', async () => {
    const { port } = await behindProxy();
    const front = await proxyTo(port, own);
    const { headers } = await visit(front, '198.51.100.1', '/api/v1/session', right);
    const cookie = [headers['set-cookie']].flat().map((one) => String(one).split(';')[0]).join('; ');
    for (const path of ['/api/v1/session', '/api/v1/session?x=.css', '/api/v1/session/x.css', '/api/v1/session;x.css', '/api/v1/session%2Fx.css', '/api/v1/session%3Fx.css', '/api/v1/session%00.css', '/files/../api/v1/session', '/files/..%2Fapi%2Fv1%2Fsession']) {
      const answer = await visit(front, '198.51.100.1', path, { headers: { cookie } });
      expect([path, answer.headers['cache-control']]).toEqual([path, 'no-store']);
    }
  });
  it('requests with two lengths, or a length and pieces, end the connection', async () => {
    const { port } = await behindProxy();
    const head = `POST /api/v1/session HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: ${SITE}\r\nX-Forwarded-Proto: https\r\nX-Forwarded-For: 198.51.100.9\r\nContent-Type: application/json\r\n`;
    const inside = `GET /api/v1/setup HTTP/1.1\r\nHost: ${HOST}\r\nX-Forwarded-Proto: https\r\n\r\n`;
    for (const lines of ['Content-Length: 5\r\nTransfer-Encoding: chunked\r\n', 'Content-Length: 5\r\nContent-Length: 6\r\n', 'Transfer-Encoding: chunked, identity\r\n', 'Transfer-Encoding : chunked\r\n', 'Transfer-Encoding: xchunked\r\n', 'Transfer-Encoding: chunked\r\nTransfer-Encoding: identity\r\n', 'Content-Length: +5\r\n', 'Content-Length: 0x5\r\n']) {
      const { status, body } = await talk(port, `${head}${lines}\r\n0\r\n\r\n${inside}`);
      expect([lines, status]).toEqual([lines, 400]);
      expect([lines, body.includes('HTTP/1.1 200')]).toEqual([lines, false]);
    }
  });
});

describe('two programs in front, such as Cloudflare and then nginx or Caddy', () => {
  /** The second one only sees the first one, and that is what it writes at the end of the list. */
  const chain = async (port: number): Promise<number> => proxyTo(await proxyTo(port, () => '192.0.2.10'), own);
  it('a stranger who guesses passwords doesn’t keep everybody else from signing in', async () => {
    const { port } = await behindProxy('192.0.2.0/24 2001:db8::/32');
    const front = await chain(port);
    for (let time = 0; time < 25; time += 1) await visit(front, '198.51.100.66', '/api/v1/session', wrong(time));
    expect((await visit(front, '203.0.113.5', '/api/v1/session', right)).status).toBe(200);
  });
  it('one visitor doesn’t use up the forms and the page to sign in for all others', async () => {
    const { port } = await behindProxy('192.0.2.0/24 2001:db8::/32');
    const front = await chain(port);
    for (let time = 0; time < 61; time += 1) await visit(front, '198.51.100.66', '/api/v1/setup');
    expect((await visit(front, '203.0.113.5', '/api/v1/setup')).status).toBe(200);
  });
  it('a visitor who says that they are such a program gets no limit of their own by that', async () => {
    const { port } = await behindProxy('192.0.2.0/24');
    const front = await chain(port);
    const statuses = [];
    for (let time = 0; time < 62; time += 1) statuses.push((await visit(front, '198.51.100.66', '/api/v1/setup', { headers: { 'x-forwarded-for': `10.0.0.${time}, 192.0.2.${time}` } })).status);
    expect(statuses).toContain(429);
  });
});

it('a WebSocket opens through the program in front for our own page, and for no other one', async () => {
  const { port } = await behindProxy();
  const front = await proxyTo(port, own);
  const signedIn = await visit(front, '198.51.100.1', '/api/v1/session', right);
  const cookie = [signedIn.headers['set-cookie']].flat().map((one) => String(one).split(';')[0]).join('; ');
  const open = (headers: Record<string, string>): Promise<string> => new Promise((resolve) => {
    const asked = request({ host: '127.0.0.1', port: front, path: '/api/v1/live', agent: false, headers: { host: HOST, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers } });
    asked.on('upgrade', (_, socket) => { socket.destroy(); resolve('open'); }).on('response', ({ statusCode }) => { asked.destroy(); resolve(String(statusCode)); }).on('error', () => { resolve('gone'); }).end();
  });
  expect(await open({ origin: SITE, cookie })).toBe('open');
  expect(await open({ origin: 'https://evil.example', cookie })).toBe('403');
  expect(await open({ origin: 'https://other.example.com', cookie })).toBe('403');
  expect(await open({ origin: SITE })).toBe('401');
});
