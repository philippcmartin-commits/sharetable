import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { Live } from '../../src/live/live.ts';
import { until } from '../live/screen.ts';
import { ADMIN, browser, dataFolder, firstAdmin, startIn } from './client.ts';

const MAIN = join(import.meta.dirname, '../../src/app/main.ts');
const children = new Set<ChildProcess>();
/** Also after a test that failed halfway, so no server stays behind. */
afterEach(async () => { for (const child of children) if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await once(child, 'exit'); } children.clear(); });
/** Its own place for the key, so that not every command here has to ask Windows. */
function keyOutside(): string {
  const file = join(dataFolder(), 'key');
  writeFileSync(file, `${randomBytes(32).toString('base64')}\n`);
  return file;
}
/** The real command in its own process, until it prints `until` or ends. */
async function command(args: string[], keyFile: string, until?: RegExp, before: string[] = []) {
  const child = spawn(process.execPath, [...before, MAIN, ...args], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, TOASTABLE_KEY_FILE: keyFile } });
  children.add(child);
  let text = '';
  const ended = once(child, 'exit');
  await new Promise<void>((resolve) => {
    const read = (part: Buffer) => { text += part.toString(); if (until?.test(text)) resolve(); };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    child.once('close', () => { resolve(); });
  });
  return { child, text: () => text, ended, code: () => child.exitCode };
}

it('first admin, workspace, base, table, records; all still there after a restart', async () => {
  const data = dataFolder();
  const first = await startIn(data);
  const { ada, workspaceId, baseId } = await firstAdmin(first);
  const table = (await ada.send('POST', `/bases/${baseId}/tables`, { name: 'Projects', fields: [{ name: 'Name', type: 'text', options: {} }, { name: 'Shout', type: 'formula', options: { formula: 'UPPER({Name})' } }] })).body;
  const records = `/bases/${baseId}/tables/${table.id}/records`;
  expect((await ada.send('POST', records, { records: [{ fields: { Name: 'House' } }] })).status).toBe(200);
  await first.stop();

  const second = await startIn(data);
  expect(second.setupCode).toBeNull();
  const again = browser(second.url);
  expect((await again.send('GET', '/setup')).body).toEqual({ needed: false });
  expect((await again.send('GET', '/workspaces')).code).toBe('notSignedIn');
  expect((await again.send('POST', '/session', { email: ADMIN.email, password: ADMIN.password })).status).toBe(200);
  expect((await again.send('GET', '/workspaces')).body.workspaces).toMatchObject([{ id: workspaceId }]);
  const { body } = await again.send('POST', `${records}/query`, {});
  expect(body.records).toHaveLength(1);
  expect(JSON.stringify(body.records)).toContain('HOUSE');
});
it('hears when the app starts in a browser on this computer, and is not fooled by other websites or programs', async () => {
  let times = 0;
  const { url } = await startIn(dataFolder(), { onArrival: () => { times += 1; } });
  const ask = (path: string, headers: Record<string, string> = {}, method = 'GET') => fetch(`${url}${path}`, { method, headers });
  // The page itself comes, but nothing in it runs. The setup asks for the second one. Another website can only send the last ones.
  const page = { 'sec-fetch-dest': 'document' };
  await ask('/', page);
  await ask('/api/v1/setup');
  await ask('/api/v1/session', {}, 'DELETE');
  for (const site of ['cross-site', 'same-site', 'none']) await ask('/api/v1/session', { 'sec-fetch-site': site });
  expect(times).toBe(0);
  await ask('/api/v1/session', { 'sec-fetch-site': 'same-origin' });
  expect(times).toBe(1);
  // A page that is open already asks again, for example because the server was away.
  await ask('/api/v1/session', { 'sec-fetch-site': 'same-origin' });
  await ask('/assets/index.js', { 'sec-fetch-dest': 'script' });
  await ask('/api/v1/session', { 'sec-fetch-site': 'same-origin' });
  expect(times).toBe(1);
  // A browser that says nothing of all that.
  await ask('/setup', { accept: 'text/html,*/*' });
  await ask('/api/v1/session');
  expect(times).toBe(2);
});
it('the code to create the first admin works once, and only the one of this start', async () => {
  const data = dataFolder();
  const first = await startIn(data);
  await first.stop();
  const second = await startIn(data);
  const ada = browser(second.url);
  expect((await ada.send('POST', '/setup', { code: first.setupCode, ...ADMIN })).code).toBe('invalidValue');
  expect((await ada.send('POST', '/setup', { code: second.setupCode, ...ADMIN })).status).toBe(200);
  expect((await browser(second.url).send('POST', '/setup', { code: second.setupCode, ...ADMIN, email: 'eve@example.com' })).code).toBe('notFound');
});
it('two people who use the code at the same moment: one becomes admin', async () => {
  const running = await startIn(dataFolder());
  const tries = await Promise.all(['ada', 'eve', 'ben'].map((name) => browser(running.url).send('POST', '/setup', { ...ADMIN, code: running.setupCode, email: `${name}@example.com` })));
  expect(tries.map(({ status }) => status).sort()).toEqual([200, 404, 404]);
});
it('a second server with the same folder, or a port that is taken, is refused and harms nothing', async () => {
  const data = dataFolder();
  const running = await startIn(data);
  await expect(startIn(data)).rejects.toThrow('already running');
  const other = dataFolder();
  await expect(startIn(other, { port: Number(new URL(running.url).port) })).rejects.toThrow('used by another program');
  await (await startIn(other)).stop();
  expect((await browser(running.url).send('GET', '/setup')).status).toBe(200);
});
it('a lost or damaged key stops the start instead of making a new one', async () => {
  const data = dataFolder();
  await (await startIn(data)).stop();
  const file = join(data, 'encryption.key');
  const key = readFileSync(file);
  writeFileSync(file, 'short');
  await expect(startIn(data)).rejects.toThrow('damaged');
  rmSync(file);
  await expect(startIn(data)).rejects.toThrow('missing');
  writeFileSync(file, key, { mode: 0o600 });
  await (await startIn(data)).stop();
});
it('answers only under its own name, on this computer only', async () => {
  const running = await startIn(dataFolder());
  const { port } = new URL(running.url);
  expect((await fetch(`http://127.0.0.1:${port}/api/v1/setup`)).status).toBe(200);
  const { default: http } = await import('node:http');
  const status = await new Promise((resolve) => { http.get({ host: '127.0.0.1', port, path: '/api/v1/setup', headers: { host: `evil.example:${port}` } }, (answer) => { answer.resume(); resolve(answer.statusCode); }); });
  expect(status).toBe(400);
});
/** Not a fixed one: several runs at the same time would talk to each other's servers. */
async function freePort(): Promise<string> {
  const { createServer } = await import('node:net');
  const server = createServer();
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => { server.close(resolve); });
  return String(port);
}
it('the command: starts, survives being killed, and lets someone in again', { timeout: 120_000 }, async () => {
  const [data, keyFile] = [dataFolder(), keyOutside()];
  const port = await freePort();
  const server = await command(['start', '--data', data, '--port', port], keyFile, /this code there: \S+/);
  const [, code] = /this code there: (\S+)/.exec(server.text()) ?? [];
  const { ada } = await firstAdmin({ url: `http://localhost:${port}`, setupCode: code ?? '' });
  expect((await command(['reset-password', ADMIN.email, '--data', data], keyFile)).text()).toContain('already running');
  expect((await ada.send('GET', '/session')).status).toBe(200);
  // It writes its log once a second, and what is killed writes nothing any more.
  await until('the log', () => existsSync(join(data, 'logs', 'server.log')) && readFileSync(join(data, 'logs', 'server.log'), 'utf8').includes('"route":"setup"'));
  server.child.kill('SIGKILL');
  await server.ended;

  const reset = await command(['reset-password', ADMIN.email, '--data', data], keyFile);
  expect([reset.code(), reset.text()]).toEqual([0, expect.stringMatching(/one hour:\s+\S+/)]);
  const unknown = await command(['restore-account', 'nobody@example.com', '--data', data], keyFile);
  expect([unknown.code(), unknown.text()]).toEqual([1, expect.stringContaining('No account')]);
  const again = await startIn(data, { key: { keyFile } });
  const secret = /one hour:\s+(\S+)/.exec(reset.text())?.[1];
  expect((await browser(again.url).send('POST', '/password/reset', { secret, password: 'violet-Gravel-tuba-31' })).status).toBe(200);
  expect((await browser(again.url).send('POST', '/session', { email: ADMIN.email, password: 'violet-Gravel-tuba-31' })).status).toBe(200);
  await again.stop();
  // Neither the code nor a secret is in the log.
  const logs = readdirSync(join(data, 'logs')).map((name) => readFileSync(join(data, 'logs', name), 'utf8')).join('');
  expect(logs).toContain('"route":"setup"');
  for (const text of [code, secret, ADMIN.password, ADMIN.email]) expect(logs).not.toContain(text);
});
it('an error that nobody caught ends the server and is in the log and on the screen with its stack', { timeout: 120_000 }, async () => {
  const [data, side, keyFile] = [dataFolder(), dataFolder(), keyOutside()];
  const file = join(side, 'broken.mjs');
  // Breaks as soon as the server has written its first line for a request, so that other lines still wait for the disk.
  writeFileSync(file, "process.on('message', () => { queueMicrotask(function brokenPart() { null.secretCause; }); });");
  const port = await freePort();
  const server = await command(['start', '--data', data, '--port', port], keyFile, /this code there: \S+/, ['--import', pathToFileURL(file).href]);
  await Promise.all(Array.from({ length: 20 }, () => fetch(`http://localhost:${port}/nothing`)));
  server.child.send('now');
  await server.ended;
  expect(server.code()).toBe(1);
  expect(server.text()).toMatch(/TypeError.*secretCause[\s\S]*at brokenPart/);
  const lines = readFileSync(join(data, 'logs', 'server.log'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  expect(lines.filter(({ route }) => route === 'unknown')).toHaveLength(20);
  expect(lines.at(-1)).toMatchObject({ job: 'crash', error: expect.stringMatching(/secretCause[\s\S]*at brokenPart/) });
  // The lock ended with the process.
  await (await startIn(data, { key: { keyFile } })).stop();
});
it('a start that fails leaves the reason in the log, and nothing that would still look into the closed database', async () => {
  const running = await startIn(dataFolder());
  const data = dataFolder();
  const closed = vi.spyOn(Live.prototype, 'close');
  await expect(startIn(data, { port: Number(new URL(running.url).port) })).rejects.toThrow('used by another program');
  expect(readFileSync(join(data, 'logs', 'server.log'), 'utf8')).toMatch(/"job":"start".*EADDRINUSE/);
  expect(closed).toHaveBeenCalled();
  closed.mockRestore();
});
it('stops soon although an answer goes out at that very moment', async () => {
  const running = await startIn(dataFolder());
  const { port, host } = new URL(running.url);
  const body = JSON.stringify({ email: ADMIN.email, password: ADMIN.password });
  const socket = connect(Number(port), '127.0.0.1');
  let answer = '';
  socket.on('data', (part) => { answer += String(part); });
  socket.write(`POST /api/v1/session HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${running.url}\r\nContent-Type: application/json\r\nExpect: 100-continue\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`);
  // The server says so itself once it has the request, however busy the computer is.
  await until('the server to take the request', () => answer.includes('100 Continue'));
  const started = performance.now();
  const stopped = running.stop();
  socket.write(body.slice(10));
  await stopped;
  expect(answer).toContain('notSignedIn');
  // Not after the 10 seconds at which open connections are cut off. Checking the password takes long on a busy PC.
  expect(performance.now() - started).toBeLessThan(9000);
}, 30_000);
