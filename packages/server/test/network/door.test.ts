import { once } from 'node:events';
import { createServer, request as plainRequest } from 'node:http';
import { request as secureRequest } from 'node:https';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { connect } from 'node:tls';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { NetworkAnswer } from '@sharetable/shared';
import type { Running } from '../../src/app/start.ts';
import { ADMIN, firstAdmin, startIn } from '../app/client.ts';
import { ask, set, signIn, until, world } from './world.ts';

const checks = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
beforeAll(() => { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; });
afterAll(() => { if (checks !== undefined) process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checks; });

test('another device signs in over HTTPS, under the names that count, and nothing answers without it', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  expect((await ada.send('GET', '/network')).body).toEqual({ network: { kind: 'off' }, addresses: [], problem: null, authority: null, joinLink: null });
  const { addresses, authority } = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  expect(addresses).toEqual([`https://studio-pc:${port}`, `https://studio-pc.local:${port}`, `https://192.168.7.7:${port}`]);
  const ca = authority?.certificate ?? '';
  const host = `studio-pc:${port}`;

  const signedIn = await signIn(port, host, { ca });
  expect(signedIn.status).toBe(200);
  const cookie = String(signedIn.headers['set-cookie']);
  expect(cookie).toMatch(/^__Host-session=[^;]+;.*Secure/);
  expect(signedIn.headers['strict-transport-security']).toBeDefined();
  const session = cookie.split(';')[0] ?? '';
  expect((await ask({ port, host, ca, headers: { cookie: session } })).text).toContain(ADMIN.email);

  expect((await signIn(port, `192.168.7.7:${port}`, { ca })).problem).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
  expect((await signIn(port, host, { ca }, 'https://evil.example')).status).toBe(403);
  expect((await signIn(port, host, { ca }, `http://${host}`)).status).toBe(403);
  expect((await ask({ port, host, ca, headers: { host: 'evil.example' } })).text).toContain('not known under this name');
  expect((await ask({ port, host })).problem).toMatch(/SELF_SIGNED|UNABLE_TO/);
  expect((await ask({ port, host, plain: true })).status).toBe(0);
  // The other way round: the server for this computer isn't open under the name of the network.
  expect((await ask({ port: Number(new URL(running.url).port), host, plain: true })).status).toBe(400);
});

/** The first bytes of a WebSocket, and when it ends. */
function webSocket(url: string, session: string, ca?: string): Promise<{ status: string; over: Promise<number> }> {
  const { host, hostname, port, protocol } = new URL(url);
  const isPlain = protocol === 'http:';
  const headers = { host, origin: `${protocol}//${host}`, cookie: session, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' };
  const options = { host: '127.0.0.1', port, path: '/api/v1/live', headers, agent: false as const };
  const request = isPlain ? plainRequest(options) : secureRequest({ ...options, servername: hostname, ...(ca ? { ca } : {}) });
  return new Promise((resolve) => {
    request.on('upgrade', (_response, socket) => {
      const over = new Promise<number>((ended) => {
        // A frame that says goodbye: 0x88, its length, and the reason as two bytes.
        socket.on('data', (part: Buffer) => { if (part[0] === 0x88) { ended(part.readUInt16BE(2)); socket.destroy(); } });
        socket.on('close', () => { ended(0); }).on('error', () => {});
      });
      resolve({ status: 'open', over });
    }).on('response', (response) => { resolve({ status: String(response.statusCode), over: Promise.resolve(0) }); request.destroy(); }).on('error', () => {}).end();
  });
}

test('closing the door ends live updates of others and leaves those of this computer, also after opening it again', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  const open = () => set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  const { authority } = await open();
  const ca = authority?.certificate ?? '';
  const session = String((await signIn(port, `studio-pc:${port}`, { ca })).headers['set-cookie']).split(';')[0] ?? '';
  const near = await webSocket(running.url, ada.cookie());
  const far = await webSocket(`https://studio-pc:${port}`, session, ca);
  expect([near.status, far.status]).toEqual(['open', 'open']);
  await set(ada, { kind: 'off' }, (answer) => answer.addresses.length === 0);
  expect(await far.over).toBe(1001);
  expect((await ask({ port, host: `studio-pc:${port}`, ca })).problem).toBe('ECONNREFUSED');
  expect(await Promise.race([near.over, new Promise((done) => { setTimeout(() => { done('still open'); }, 300); })])).toBe('still open');
  // Devices that installed the certificate don't have to do it again.
  expect((await open()).authority).toEqual(authority);
  expect((await ask({ port, host: `studio-pc:${port}`, ca, headers: { cookie: session } })).status).toBe(200);
});

test('a new address gets a new certificate without a restart, and a new name says so', async () => {
  const { data, running, hosts, port } = await world();
  const { ada } = await firstAdmin(running);
  const first = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  const ca = first.authority?.certificate ?? '';
  const shown = (): Promise<string> => new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port, ca, servername: 'studio-pc' }, () => { resolve(socket.getPeerCertificate().subjectaltname ?? ''); socket.destroy(); }).on('error', reject);
  });
  expect(await shown()).toBe('DNS:studio-pc, DNS:studio-pc.local, DNS:localhost, IP Address:192.168.7.7');
  hosts.addresses = ['10.1.2.3'];
  // Any change looks again; so does a round every minute.
  const second = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.includes(`https://10.1.2.3:${port}`));
  expect(second.addresses).not.toContain(`https://192.168.7.7:${port}`);
  expect(await shown()).toContain('10.1.2.3');
  hosts.names = ['new-pc', 'new-pc.local', 'localhost'];
  const third = await set(ada, { kind: 'certificate', port }, (answer) => answer.problem === 'changed');
  expect(third.addresses).toEqual([`https://10.1.2.3:${port}`]);
  const fourth = await set(ada, { kind: 'certificate', port, newAuthority: true }, (answer) => answer.problem === null && answer.addresses.length > 0);
  expect([fourth.addresses[0], fourth.authority?.fingerprint === first.authority?.fingerprint]).toEqual([`https://new-pc:${port}`, false]);

  await running.stop();
  const stored = new DatabaseSync(join(data, 'sharetable.db'), { readOnly: true });
  expect(JSON.stringify(stored.prepare('SELECT * FROM network').all())).not.toContain('PRIVATE KEY');
  expect(JSON.stringify(stored.prepare("SELECT * FROM audit_log WHERE action = 'setNetwork'").all())).not.toMatch(/PRIVATE KEY|BEGIN/);
  stored.close();
});

test('the door is open again after a restart, and a used port never stops the server for this computer', async () => {
  const { data, hosts, running, port } = await world();
  const { ada } = await firstAdmin(running);
  await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  await running.stop();
  const again = async (): Promise<Running> => startIn(data, { network: { everywhere: '127.0.0.1', hosts: () => hosts } });
  const second = await again();
  await until(async () => (await ask({ port, host: 'x' })).problem ?? '', (problem) => problem !== 'ECONNREFUSED');
  await second.stop();

  const other = createServer().listen(port, '127.0.0.1');
  await once(other, 'listening');
  const third = await again();
  await until(() => third.parts.handlers.readNetwork({ actor: { kind: 'user', userId: third.parts.accounts.data.users.list()[0]?.id } } as never) as NetworkAnswer, ({ problem }) => problem === 'portUsed');
  expect((await fetch(`${third.url}/api/v1/session`)).status).toBeLessThan(500);
  other.close();
});

test('right after a change nobody is told the problem of the door before, or they would stop looking', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  const other = createServer().listen(0, '127.0.0.1');
  await once(other, 'listening');
  const used = (other.address() as AddressInfo).port;
  await set(ada, { kind: 'certificate', port: used }, ({ problem }) => problem === 'portUsed');
  expect((await ada.send('PUT', '/network', { kind: 'certificate', port })).body).toMatchObject({ problem: null, addresses: [], joinLink: null });
  await until(async () => (await ada.send('GET', '/network')).body as NetworkAnswer, ({ addresses, problem }) => addresses.length > 0 && problem === null);
  other.close();
});

test('behind a proxy: only over HTTPS, only under its name, and the visitor is who the proxy says', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  const { addresses } = await set(ada, { kind: 'proxy', port, address: 'https://tables.example.com', from: null, before: null }, (answer) => answer.addresses.length > 0);
  expect(addresses).toEqual(['https://tables.example.com']);
  const host = 'tables.example.com';
  const through = (forwarded: string, more: Record<string, string> = {}) => signIn(port, host, { plain: true, headers: { origin: `https://${host}`, 'x-forwarded-proto': 'https', 'x-forwarded-for': forwarded, ...more } });
  // The first address was sent by the visitor to look like somebody else.
  expect((await through('1.1.1.1, 203.0.113.9')).status).toBe(200);
  const { entries } = (await ada.send('GET', '/audit')).body as { entries: { address: string }[] };
  expect(entries.some((entry) => entry.address === '203.0.113.9')).toBe(true);
  expect(entries.some((entry) => entry.address === '1.1.1.1')).toBe(false);
  expect((await through('203.0.113.9', { 'x-forwarded-proto': 'http' })).text).toContain('X-Forwarded-Proto');
  // Somebody types the address without "https://". Only pages, and only under our own name.
  const typed = (path: string, name = host) => ask({ port, host: name, plain: true, path, headers: { 'x-forwarded-proto': 'http', 'x-forwarded-for': '203.0.113.9' } });
  expect(await typed('/join?x=1')).toMatchObject({ status: 308, headers: { location: `https://${host}/join?x=1` } });
  expect([(await typed('/api/v1/session')).status, (await typed('/', 'evil.example')).status]).toEqual([400, 400]);
  expect((await signIn(port, 'evil.example', { plain: true, headers: { origin: 'https://evil.example', 'x-forwarded-proto': 'https' } })).status).toBe(400);
  // The server for this computer believes nobody who says so.
  await ask({ port: Number(new URL(running.url).port), host: new URL(running.url).host, plain: true, method: 'POST', body: { email: ADMIN.email, password: 'wrong' }, headers: { origin: running.url, 'x-forwarded-for': '198.51.100.7' } });
  expect(JSON.stringify((await ada.send('GET', '/audit')).body)).not.toContain('198.51.100.7');
});

test('a proxy elsewhere: nobody but its network may connect, and the whole world is no proxy', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  const headers = { origin: 'https://tables.example.com', 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.9' };
  const proxy = (from: string, before: string | null = null) => ({ kind: 'proxy', port, address: 'https://tables.example.com', from, before }) as const;
  await set(ada, proxy('172.18.0.0/16'), (answer) => answer.addresses.length > 0);
  expect((await signIn(port, 'tables.example.com', { plain: true, headers })).status).toBe(0);
  await set(ada, proxy('127.0.0.0/8'), (answer) => answer.network.kind === 'proxy' && answer.network.from === '127.0.0.0/8');
  await until(async () => (await signIn(port, 'tables.example.com', { plain: true, headers })).status, (status) => status === 200);
  for (const from of ['0.0.0.0/0', '1.2.3.4/3', '::/0', '300.1.1.1', '10.0.0.0/33']) expect([from, (await ada.send('PUT', '/network', proxy(from))).code]).toEqual([from, 'invalidValue']);
  for (const before of ['0.0.0.0/0', '173.245.48.0/20 0.0.0.0/3', '::/0', '2606::/16', '300.1.1.1', '1.2.3']) expect([before, (await ada.send('PUT', '/network', proxy('127.0.0.0/8', before))).code]).toEqual([before, 'invalidValue']);
  expect((await ada.send('PUT', '/network', proxy('127.0.0.0/8', ' 173.245.48.0/20,\n2400:cb00::/32 '))).body).toMatchObject({ network: { before: '173.245.48.0/20 2400:cb00::/32' } });
  for (const address of ['http://tables.example.com', 'https://a.example/path', 'https://user:pass@a.example']) expect((await ada.send('PUT', '/network', { ...proxy('10.0.0.5'), address })).status).toBe(400);
});
