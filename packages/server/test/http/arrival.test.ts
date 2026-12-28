import { request } from 'node:http';
import { connect } from 'node:net';
import type { IncomingMessage } from 'node:http';
import { PassThrough } from 'node:stream';
import { setTimeout as after } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { baseId, p, tables } from '../records/fixture.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';

const { projects } = tables;
/** Server and sender share this process, so on a busy computer both can stand still for a while. That must not count as too slow. */
const LIMITS = { totalMs: 1000, fileMs: 800, fileBytes: 40 };
const FILE = 'content-type: multipart/form-data; boundary=b';
const HEAD = '--b\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\nbegin';
async function start() {
  const s = await contentSite({ arrival: LIMITS });
  const [ben, vera] = [await s.member('Bert', 'editor'), await s.member('Vera', 'viewer')];
  const house = s.create(projects, { [p.name]: 'House' });
  return { s, ben, vera, files: `records/${house}/fields/${p.files}/attachments` };
}
/** Sends the parts with a pause after each. `text` is the answer, `ms` when the connection was closed or the answer complete. */
function send(s: ContentSite, who: Member, path: string, type: string, parts: Iterable<string>, pause: number, end = true) {
  const began = performance.now();
  const [, contentType = ''] = type.split(': ');
  const sending = request({ port: s.port, host: '127.0.0.1', method: 'POST', path: `/api/v1/bases/${baseId}/tables/${projects}/${path}`, headers: { ...who.headers, 'content-type': contentType, 'transfer-encoding': 'chunked' } });
  let [text, status] = ['', 0];
  sending.on('response', (answer: IncomingMessage) => { status = answer.statusCode ?? 0; answer.on('data', (part) => { text += part; }); answer.on('error', () => undefined); });
  const closed = new Promise<void>((resolve) => { sending.on('error', () => undefined); sending.on('close', resolve); });
  const all = (async () => {
    for (const part of parts) { if (sending.destroyed) break; sending.write(part); await after(pause); }
    if (end) sending.end();
    await closed;
    return { status, text, ms: performance.now() - began };
  })();
  return all;
}

it('a file may take longer than any other request as long as data keeps coming', async () => {
  const { s, ben, files } = await start();
  const { status, ms } = await send(s, ben, files, FILE, [HEAD, ...Array.from({ length: 16 }, () => 'more'.repeat(10)), '\r\n--b--\r\n'], 120);
  expect(status).toBe(200);
  expect(ms).toBeGreaterThan(LIMITS.totalMs * 1.5);
  expect(s.onDisk()).toHaveLength(1);
});
it('a file that stops coming is ended and leaves nothing behind', async () => {
  const { s, ben, files } = await start();
  const { status, text, ms } = await send(s, ben, files, FILE, [HEAD, 'more', 'more'], 50, false);
  expect([status, text]).toEqual([408, expect.stringContaining('tooSlow')]);
  expect(ms).toBeGreaterThan(LIMITS.fileMs * 0.9);
  expect(ms).toBeLessThan(5000);
  await expect.poll(() => s.onDisk()).toEqual([]);
  // Its place is free again, a moment after the file is gone.
  const free = (): number => { const slot = s.slots.take(s.w.db, ben.id, s.limits.storageBytes, s.limits.storageBytes); slot.done(0); return slot.maxBytes; };
  await expect.poll(free).toBe(s.limits.storageBytes);
});
it('a file that comes drop by drop is ended too, however steadily it drops', async () => {
  const { s, ben, files } = await start();
  const { status, ms } = await send(s, ben, files, FILE, [HEAD, ...Array.from({ length: 40 }, () => 'x')], 200, false);
  // Someone who is still sending when the connection closes may miss the answer.
  expect([408, 0]).toContain(status);
  expect(ms).toBeLessThan(6000);
  await expect.poll(() => s.onDisk()).toEqual([]);
});
it('everything else has a limit for all of it, however steadily it comes', async () => {
  const { s, ben } = await start();
  const { status, ms } = await send(s, ben, 'records', 'content-type: application/json', ['{"records":[', ...Array.from({ length: 60 }, () => ' ')], 30, false);
  // Someone who is still sending when the connection closes may miss the answer.
  expect([408, 0]).toContain(status);
  expect(ms).toBeGreaterThan(LIMITS.totalMs * 0.9);
  expect(ms).toBeLessThan(LIMITS.totalMs + 4000);
});
it('someone who may not upload gets no more time by calling it a file', async () => {
  const { s, vera, files } = await start();
  const { status, ms } = await send(s, vera, files, FILE, [HEAD, ...Array.from({ length: 60 }, () => 'more')], 30, false);
  expect([403, 0]).toContain(status);
  expect(ms).toBeLessThan(LIMITS.totalMs + 4000);
});
it('work that takes longer than the limit is not ended once the request is complete', async () => {
  const { s, ben } = await start();
  s.w.db.prepare("UPDATE role_grants SET role = 'owner' WHERE principal_id = ?").run(ben.id);
  // A disk that takes long to say that it can't.
  s.exportFiles.read = (() => {
    const file = new PassThrough();
    setTimeout(() => { file.destroy(new Error('read at last')); }, LIMITS.totalMs * 2);
    return file;
  }) as never;
  const { id } = (await ben.send('POST', `${projects}/exports`, { viewId: null })).body;
  await s.exports.settled();
  const began = performance.now();
  expect((await ben.send('GET', `${projects}/exports/${id}`)).code).toBe('serverError');
  expect(performance.now() - began).toBeGreaterThan(LIMITS.totalMs * 1.5);
});
it('asking for a WebSocket at an address that cannot be read leaves no connection open', async () => {
  const { s } = await start();
  const socket = connect(s.port, '127.0.0.1');
  let text = '';
  socket.on('data', (part) => { text += String(part); });
  socket.write(`GET /%zz HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  await new Promise((closed) => { socket.once('close', closed); });
  expect(text).toMatch(/^HTTP\/1.1 400/);
});
