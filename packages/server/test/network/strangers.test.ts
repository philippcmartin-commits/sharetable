import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { firstAdmin } from '../app/client.ts';
import { ask, set, signIn, world } from './world.ts';

const checks = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
beforeAll(() => { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; });
afterAll(() => { if (checks !== undefined) process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checks; });
async function open() {
  const w = await world();
  const { ada } = await firstAdmin(w.running);
  const { authority } = await set(ada, { kind: 'certificate', port: w.port }, (answer) => answer.addresses.length > 0);
  return { ...w, ada, ca: authority?.certificate ?? '', host: `studio-pc:${w.port}` };
}

it('people can sign in while a stranger holds many connections open without a word', async () => {
  const { port, ca, host } = await open();
  const held: Socket[] = [];
  let refused = 0;
  // One after the other, so that no queue is ever full.
  for (let nr = 0; nr < 1500 && refused < 20; nr += 1) await new Promise<void>((done) => {
    const socket = connect(port, '127.0.0.1', () => { held.push(socket); done(); }).on('error', () => { refused += 1; done(); });
  });
  try { expect((await signIn(port, host, { ca })).status).toBe(200); } finally { for (const socket of held) socket.destroy(); }
}, 60_000);

it('other names, forged headers and old TLS get nowhere', async () => {
  const { port, ca, host, ada } = await open();
  for (const name of ['evil.example', 'studio-pc.evil.example', `studio-pc:${port}.evil.example`, `evil@studio-pc:${port}`, `studio-pc.:${port}`, `127.0.0.1:${port}`, 'studio-pc', `studio-pc:${port}, evil.example`, '']) {
    const { status } = await ask({ port, host, ca, headers: { host: name } });
    if (/evil/.test(name)) expect(status, name).toBe(400);
  }
  const answer = await signIn(port, host, { ca, headers: { origin: `https://${host}`, 'x-forwarded-for': '9.9.9.9', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'http', forwarded: 'for=9.9.9.9' } });
  expect(answer.status).toBe(200);
  expect(JSON.stringify((await ada.send('GET', '/audit')).body)).not.toContain('9.9.9.9');
  const old = await new Promise<string>((done) => {
    const socket = tlsConnect({ host: '127.0.0.1', port, ca, servername: 'studio-pc', minVersion: 'TLSv1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' }, () => { done(socket.getProtocol() ?? ''); socket.destroy(); }).on('error', (error) => { done(`refused: ${(error as { code?: string }).code}`); });
  });
  expect(old).toMatch(/^refused/);
  // Many wrong starts, then a right one.
  for (const start of ['GET / HTTP/1.1\r\n\r\n', '\u0016\u0003\u0001\u00ff\u00ff', '\0'.repeat(1000)]) await new Promise<void>((done) => { const socket = connect(port, '127.0.0.1', () => { socket.end(start, 'latin1'); }).on('close', () => { done(); }).on('error', () => {}).resume(); });
  expect((await ask({ port, host, ca })).status).toBeLessThan(500);
}, 60_000);
