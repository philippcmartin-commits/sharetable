import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { COMMANDS } from '../../src/app/commands.ts';
import type { CommandWords } from '../../src/app/commands.ts';
import { openDataFolder } from '../../src/app/dataFolder.ts';
import { PARENT_LISTENS } from '../../src/app/parent.ts';
import { wire } from '../../src/app/wire.ts';
import { storedNetwork } from '../../src/data/accounts/network.ts';
import { ADMIN, browser, dataFolder, firstAdmin, startIn } from '../app/client.ts';

const network = { everywhere: '127.0.0.1', hosts: () => ({ names: ['rented'], addresses: [] }) };
/** As `main.ts` does it, while the server is stopped. */
function type(data: string, command: string, words: Partial<CommandWords> = {}): string {
  const folder = openDataFolder(data, { protection: null });
  try { return COMMANDS[command]!(wire({ folder, clock: Date.now, log: () => {} }), { what: undefined, doorPort: undefined, from: undefined, ...words }); } finally { folder.close(); }
}
async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}
const throughProxy = (port: number, method: string, path: string, body?: unknown): Promise<number> => new Promise((resolve) => {
  request({ host: '127.0.0.1', port, method, path: `/api/v1${path}`, agent: false, headers: {
    host: 'tables.example.com', origin: 'https://tables.example.com', 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7', 'content-type': 'application/json',
  } }, (answer) => { answer.resume(); resolve(answer.statusCode ?? 0); }).on('error', () => { resolve(0); }).end(body === undefined ? undefined : JSON.stringify(body));
});
async function reached(port: number): Promise<number> {
  for (let tries = 0; tries < 60; tries += 1) {
    const status = await throughProxy(port, 'GET', '/session');
    if (status !== 0) return status;
    await new Promise((done) => { setTimeout(done, 50); });
  }
  return 0;
}

test('on a rented server: the door is opened by a command, and the first admin comes in through it with the code', async () => {
  const data = dataFolder();
  await (await startIn(data, { network })).stop();
  const port = await freePort();
  expect(type(data, 'open-for-proxy', { what: 'https://tables.example.com', doorPort: String(port) })).toContain(`port ${port}`);
  const running = await startIn(data, { network });
  expect(await reached(port)).not.toBe(0);
  expect(await throughProxy(port, 'POST', '/setup', { code: 'not-the-code', ...ADMIN })).toBeGreaterThanOrEqual(400);
  expect(await throughProxy(port, 'POST', '/setup', { code: running.setupCode, ...ADMIN })).toBeLessThan(300);
  await running.stop();
  type(data, 'close-door');
  const after = await startIn(data, { network });
  expect(await throughProxy(port, 'GET', '/session')).toBe(0);
  const audit = after.parts.store.db.prepare("SELECT details FROM audit_log WHERE action = 'setNetwork' ORDER BY rowid").all().map(({ details }) => JSON.parse(String(details)));
  expect(audit).toMatchObject([{ onServer: true, kind: 'proxy', result: 'done' }, { onServer: true, kind: 'off', result: 'done' }]);
});

test('a mistake in the command changes nothing and says what is wrong', async () => {
  const data = dataFolder();
  await (await startIn(data, { network })).stop();
  const good = { what: 'https://tables.example.com' };
  for (const words of [{}, { what: 'http://tables.example.com' }, { what: 'tables.example.com' }, { ...good, doorPort: '99999' }, { ...good, doorPort: 'x' }, { ...good, from: '0.0.0.0/0' }, { ...good, from: 'proxy' }]) {
    expect(() => type(data, 'open-for-proxy', words), JSON.stringify(words)).toThrow();
  }
  expect(() => type(data, 'reset-password')).toThrow('for whom');
  expect(() => type(data, 'reset-password', { what: 'nobody@example.com' })).toThrow('No account');
  const folder = openDataFolder(data, { protection: null });
  try { expect(storedNetwork(folder.db).door).toEqual({ kind: 'off' }); } finally { folder.close(); }
});

test('the real program tells the one that started it how others get in, and when it is there in a browser', async () => {
  const [data, keys, port] = [dataFolder(), dataFolder(), await freePort()];
  const keyFile = join(keys, 'key');
  writeFileSync(keyFile, `${randomBytes(32).toString('base64')}\n`);
  const main = (...args: string[]) => spawn(process.execPath, [join(import.meta.dirname, '../../src/app/main.ts'), ...args, '--data', data], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { ...process.env, SHARETABLE_KEY_FILE: keyFile, [PARENT_LISTENS]: '1' } });
  // Behind a program on this computer, so nothing listens for the network.
  expect(await once(main('open-for-proxy', 'https://tables.example.com', '--door-port', String(port)), 'exit')).toEqual([0, null]);
  const server = main('start', '--port', String(await freePort()));
  try {
    const told: unknown[] = [];
    server.on('message', (message) => { told.push(message); });
    const heard = async (count: number): Promise<void> => { while (told.length < count && server.exitCode === null) await new Promise((done) => { setTimeout(done, 20); }); };
    await heard(4);
    expect(told[0]).toEqual({ type: 'arrived', at: null });
    expect(told).toContainEqual({ type: 'door', door: { port: null, link: expect.stringMatching(/^https:\/\/tables\.example\.com\/join#/) as string } });
    expect(told.findIndex((one) => (one as { type: string }).type === 'copies')).toBeLessThan(told.findIndex((one) => (one as { type: string }).type === 'running'));
    expect(told).toContainEqual({ type: 'copies', copies: { folders: [], bases: [] } });
    expect(told).toContainEqual(expect.objectContaining({ type: 'running' }));
    const { url = '' } = told.find((one): one is { url: string } => (one as { type: string }).type === 'running') ?? {};
    await fetch(url, { headers: { 'sec-fetch-dest': 'document' } });
    await fetch(`${url}/api/v1/session`);
    await heard(5);
    expect(told[4]).toEqual({ type: 'arrived', at: expect.stringMatching(/^\d{4}-.*Z$/) as string });
    server.send('stop');
    await once(server, 'exit');
  } finally { server.kill(); }
});

test('on the internet only once everybody who manages it has a second factor', async () => {
  const data = dataFolder();
  const running = await startIn(data, { network });
  expect(running.setupCode).not.toBeNull();
  await running.stop();
  const open = (): string => type(data, 'open-to-internet', { what: 'https://app.example.com', doorPort: '4343', from: '0.0.0.0/0', before: '0.0.0.0/0' });
  expect(open).toThrow('No second factor: nobody has an account yet');
  const again = await startIn(data, { network });
  expect((await browser(again.url).send('POST', '/setup', { code: again.setupCode, ...ADMIN })).status).toBeLessThan(300);
  await again.stop();
  expect(() => type(data, 'ready-for-internet')).toThrow(`No second factor: ${ADMIN.email}`);
  expect(open).toThrow('No second factor');
  const folder = openDataFolder(data, { protection: null });
  try {
    expect(storedNetwork(folder.db).door).toEqual({ kind: 'off' });
    folder.db.prepare("UPDATE users SET totp_secret_encrypted = 'x'").run();
  } finally { folder.close(); }
  expect(type(data, 'ready-for-internet')).toContain('second factor');
  open();
  const after = openDataFolder(data, { protection: null });
  // Whatever else is said, only programs on this computer get in.
  try { expect(storedNetwork(after.db).door).toEqual({ kind: 'proxy', port: 4343, address: 'https://app.example.com', from: null, before: null, internet: { instead: null } }); } finally { after.close(); }
  expect(type(data, 'leave-internet')).toContain('Only this computer');
  expect(doorIn(data)).toEqual({ kind: 'off' });
});
/** What is stored, or stores something before. */
function doorIn(data: string, change?: string): unknown {
  const folder = openDataFolder(data, { protection: null });
  try { if (change) folder.db.exec(change); return storedNetwork(folder.db).door; } finally { folder.close(); }
}
test('off the internet again: the way in for the own network is as it was, but no other program in front', async () => {
  const data = dataFolder();
  const running = await startIn(data, { network });
  const { ada } = await firstAdmin(running);
  const port = await freePort();
  expect((await ada.send('PUT', '/network', { kind: 'certificate', port })).status).toBe(200);
  await running.stop();
  doorIn(data, "UPDATE users SET totp_secret_encrypted = 'x'");
  const open = (): string => type(data, 'open-to-internet', { what: 'https://app.example.com', doorPort: '4343' });
  open();
  // A second time, with another name: still the first one counts.
  open();
  expect(doorIn(data)).toMatchObject({ kind: 'proxy', internet: { instead: port } });
  expect(type(data, 'leave-internet')).toContain('own network is back');
  expect(doorIn(data)).toEqual({ kind: 'certificate', port });
  type(data, 'open-for-proxy', { what: 'https://tables.example.com' });
  open();
  type(data, 'leave-internet');
  expect(doorIn(data)).toEqual({ kind: 'off' });
});
test('the server says for whom its door is open, and only once it is', async () => {
  const data = dataFolder();
  const first = await startIn(data, { network });
  await firstAdmin(first);
  await first.stop();
  doorIn(data, "UPDATE users SET totp_secret_encrypted = 'x'");
  const port = await freePort();
  type(data, 'open-to-internet', { what: 'https://app.example.com', doorPort: String(port) });
  const heard = async (): Promise<unknown[]> => {
    const doors: unknown[] = [];
    const running = await startIn(data, { network, onDoor: (door) => { doors.push(door?.internet); } });
    try { await expect.poll(() => doors.length, { timeout: 5000 }).toBeGreaterThan(0); } finally { await running.stop(); }
    return doors;
  };
  expect((await heard()).at(-1)).toEqual({ address: 'https://app.example.com', port });
  // Another program was faster. What comes from the internet must not get there.
  const other = createServer().listen(port, '127.0.0.1');
  await once(other, 'listening');
  try { expect((await heard()).filter(Boolean)).toEqual([]); } finally { other.close(); }
});
