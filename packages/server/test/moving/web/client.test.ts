import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { certificateFor } from '../../mail/certificate.ts';
import { web } from '../../scripts/web.ts';
import { messagesOf } from '../../../src/moving/web/events.ts';
import { waitAskedFor } from '../../../src/moving/web/trouble.ts';
import { clientFor, quickClock, sendJson } from './client.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-web-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
const SECRET = 'patSecret.0123456789';
const login = (port: number) => ({ hosts: [`127.0.0.1:${port}`], headers: () => ({ authorization: `Bearer ${SECRET}` }) });

describe('one answer', () => {
  it('comes with its status, also a refusal, and the login goes along', async () => {
    const { url, port, seen } = await web(({ path }, response) => { sendJson(response, { path }, path === '/no' ? 403 : 200, { 'x-one': '1' }); });
    const client = clientFor([port], { login: login(port) });
    expect(await client.json(`${url}/yes?a=1`)).toMatchObject({ status: 200, value: { path: '/yes?a=1' }, headers: { 'x-one': '1' } });
    expect(await client.json(`${url}/no`)).toMatchObject({ status: 403, value: { path: '/no' } });
    await client.json(url, { body: { a: 'ä' }, headers: { 'x-two': '2' } });
    expect(seen).toMatchObject([
      { method: 'GET', body: '', headers: { authorization: `Bearer ${SECRET}` } }, { method: 'GET' }, { method: 'POST', body: '{"a":"ä"}', headers: { 'content-type': 'application/json', 'x-two': '2' } },
    ]);
  });
  it('is never one of another address: no redirect is followed', async () => {
    const { url, port, seen } = await web((_, response) => { response.writeHead(302, { location: '/other' }).end(); });
    expect(await clientFor([port]).json(url)).toMatchObject({ status: 302, value: null });
    expect(seen).toHaveLength(1);
  });
  it('that can\'t be read is tried again some times and then given up', async () => {
    const { url, port, seen } = await web((_, response) => { response.end('<html>'); });
    await expect(clientFor([port]).json(url)).rejects.toMatchObject({ kind: 'broken' });
    expect(seen).toHaveLength(4);
  });
  it('is refused if it is nested too deep', async () => {
    const { url, port } = await web((_, response) => { response.end(`${'['.repeat(100_000)}${']'.repeat(100_000)}`); });
    await expect(clientFor([port]).json(url)).rejects.toMatchObject({ kind: 'broken' });
  });
  it('is refused if it is too large, also once unpacked, and not asked for again', async () => {
    const { url, port, seen } = await web(({ path }, response) => {
      const body = Buffer.from(JSON.stringify('x'.repeat(50_000)));
      if (path === '/packed') response.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(body)); else response.end(body);
    });
    const client = clientFor([port], { limits: { answerBytes: 40_000 } });
    for (const path of ['/', '/packed']) await expect(client.json(url + path)).rejects.toMatchObject({ kind: 'tooLarge' });
    expect(seen).toHaveLength(2);
    expect(await clientFor([port]).json(`${url}/packed`)).toMatchObject({ value: 'x'.repeat(50_000) });
  });
  it('that never ends is given up', async () => {
    const { url, port } = await web((_, response) => { response.write('['); });
    await expect(clientFor([port], { limits: { answerSeconds: 0.1, patienceSeconds: 2 } }).json(url)).rejects.toMatchObject({ kind: 'unreachable' });
  });
  it('can be one message in an event stream that stays open', async () => {
    const { url, port, seen } = await web((_, response) => {
      response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      response.write(': hello\n\nevent: message\ndata: {"id":0}\n\ndata: no JSON\n\ndata: {"id":1,\r\ndata:"a":"ä"}\r\n\r\ndata: {"id":2}\n\n');
    });
    expect(await clientFor([port]).json(url, { body: {}, isAnswer: (one) => (one as { id: number }).id === 1 })).toMatchObject({ status: 200, value: { id: 1, a: 'ä' } });
    expect(seen[0]?.headers.accept).toBe('application/json, text/event-stream');
  });
});

describe('event streams', () => {
  it.each([1, 2, 3, 7, 1000])('are the same however they are cut (%i bytes)', async (size) => {
    const bytes = Buffer.from('data: a\r\ndata: ä\r\n\r\nid: 3\rdata:b\r\rdata: c\n\ndata: open');
    async function* pieces() { for (let at = 0; at < bytes.length; at += size) { await Promise.resolve(); yield bytes.subarray(at, at + size); } }
    const found: string[] = [];
    for await (const message of messagesOf(pieces())) found.push(message);
    expect(found).toEqual(['a\nä', 'b', 'c', 'open']);
  });
});

describe('waiting', () => {
  it('spreads the requests, however many ask at once', async () => {
    const { url, port } = await web((_, response) => { sendJson(response, 1); });
    const clock = quickClock();
    const client = clientFor([port], { clock, perSecond: 4 });
    await Promise.all(Array.from({ length: 9 }, () => client.json(url)));
    expect(clock.now()).toBeGreaterThanOrEqual(2000);
  });
  it.each([[{}, 30_000], [{ 'retry-after': '7' }, 7000]])('pauses for everybody after a 429 with %j', async (headers, ms) => {
    let refusals = 1;
    const clock = quickClock();
    const { url, port, seen } = await web((_, response) => { if (refusals-- > 0) sendJson(response, {}, 429, headers as Record<string, string>); else sendJson(response, 'well'); });
    const client = clientFor([port], { clock });
    expect(await client.json(url)).toMatchObject({ value: 'well' });
    expect(clock.waits[0]).toBe(ms);
    expect(seen).toHaveLength(2);
  });
  it('gives up at once if the server wants more time than there is', async () => {
    const { url, port, seen } = await web((_, response) => { sendJson(response, {}, 429, { 'retry-after': '86400' }); });
    await expect(clientFor([port]).json(url)).rejects.toMatchObject({ kind: 'unreachable', status: 429 });
    expect(seen).toHaveLength(1);
  });
  it('goes on after errors of the server and a lost connection, longer and longer, and ends when patience ends', async () => {
    let round = 0;
    const clock = quickClock();
    const { url, port } = await web((_, response) => { round += 1; if (round === 1) sendJson(response, {}, 503); else if (round === 2) response.destroy(); else if (round === 3) { response.writeHead(200, { 'content-length': '99' }).write('{'); setTimeout(() => { response.destroy(); }, 5); } else sendJson(response, round); });
    expect(await clientFor([port], { clock }).json(url)).toMatchObject({ value: 4 });
    expect(clock.waits.filter((ms) => ms >= 1000)).toEqual([1000, 2000, 4000]);
    const other = quickClock();
    const bad = await web((_, response) => { sendJson(response, {}, 500); });
    await expect(clientFor([bad.port], { clock: other }).json(bad.url, { patienceSeconds: 20 })).rejects.toMatchObject({ kind: 'unreachable', status: 500 });
    expect(other.now()).toBeLessThanOrEqual(20_000);
    expect(bad.seen).toHaveLength(5);
  });
  it('reads how long to wait in both ways it can be written', () => {
    expect([waitAskedFor('3'), waitAskedFor('Sat, 26 Dec 2026 10:00:10 GMT', Date.parse('2026-12-26T10:00:00Z')), waitAskedFor('Sat, 26 Dec 2020 10:00:10 GMT'), waitAskedFor('soon'), waitAskedFor('-5'), waitAskedFor(undefined)]).toEqual([3000, 10_000, 0, null, null, null]);
  });
});

describe('a stop', () => {
  it('ends an answer, a file and a pause at once, with its own reason', async () => {
    const { url, port } = await web(({ path }, response) => { if (path === '/pause') sendJson(response, {}, 429); else response.writeHead(200).write('['); });
    const reason = new Error('Stopped by somebody');
    for (const work of [
      (client: ReturnType<typeof clientFor>) => client.json(url), (client: ReturnType<typeof clientFor>) => client.json(`${url}/pause`), (client: ReturnType<typeof clientFor>) => client.save(url, join(folder, 'stopped'), 100),
    ]) {
      const stopping = new AbortController();
      // With the real clock, so that it really waits.
      const { realClock } = await import('../../../src/moving/web/turns.ts');
      const going = work(clientFor([port], { signal: stopping.signal, clock: realClock }));
      setTimeout(() => { stopping.abort(reason); }, 60);
      await expect(going).rejects.toBe(reason);
    }
    expect(existsSync(join(folder, 'stopped'))).toBe(false);
  });
});

describe('where requests may go', () => {
  it.each(['http://example.com/', 'https://other.example.com/', 'https://api.example.com:8443/', 'https://api.example.com.evil.test/', 'https://files.example.org.evil.test/', 'https://files.example.org/', 'https://evilfiles.example.org/',
    'file:///etc/passwd', 'ftp://api.example.com/', 'https://user:secret@api.example.com/', 'https://127.0.0.1/', 'https://192.168.1.1/', 'no address', '/path', 'http://api.example.com/', 'https://2130706433/'])('refuses %s without a request', async (address) => {
    const client = clientFor([], { hosts: ['api.example.com', '*.files.example.org'], resolve: () => Promise.reject(new Error('It was looked up')) });
    const thrown: unknown = await client.json(address).then(() => null, (error: unknown) => error);
    expect(thrown).toMatchObject({ kind: 'refused' });
    expect(String(thrown)).not.toContain('secret');
  });
  it('refuses a name on the list that leads into the local network, and does not try again', async () => {
    let asked = 0;
    const resolve = (address: string) => () => { asked += 1; return Promise.resolve(['93.184.216.34', address]); };
    for (const address of ['127.0.0.1', '192.168.1.1', '10.0.0.1', '169.254.169.254', '::1', 'fe80::1', '::ffff:127.0.0.1']) {
      await expect(clientFor([], { hosts: ['*.example.org'], resolve: resolve(address) }).save('https://a.example.org/file', join(folder, 'x'), 1)).rejects.toMatchObject({ kind: 'refused' });
    }
    expect(asked).toBe(7);
  });
  it('checks each redirect of a file, and gives the login to nobody else', async () => {
    const other = await web((_, response) => { response.end('other'); });
    const { url, port, seen } = await web(({ path }, response) => {
      const to = ({ '/good': other.url, '/round': '/round', '/file': 'file:///etc/passwd', '/router': 'http://192.168.1.1/' } as Record<string, string>)[path];
      if (to === undefined) response.end('here'); else response.writeHead(302, { location: to }).end();
    });
    const to = join(folder, 'redirected');
    const client = clientFor([port, other.port], { login: login(port) });
    await client.save(`${url}/good`, to, 100);
    expect(readFileSync(to, 'utf8')).toBe('other');
    expect([seen[0]?.headers.authorization, other.seen[0]?.headers.authorization]).toEqual([`Bearer ${SECRET}`, undefined]);
    for (const path of ['/file', '/router']) await expect(client.save(url + path, to, 100)).rejects.toMatchObject({ kind: 'refused' });
    await expect(client.save(`${url}/round`, to, 100)).rejects.toMatchObject({ kind: 'status', status: 302 });
    await expect(clientFor([port]).save(`${url}/good`, to, 100)).rejects.toMatchObject({ kind: 'refused' });
    expect(other.seen).toHaveLength(1);
  });
  it('trusts only a certificate for this name', async () => {
    const [good, bad] = [certificateFor('files.example.org'), certificateFor('other.example.org')];
    for (const [certificate, ca] of [[good, undefined], [bad, bad.cert]] as const) {
      const { port, seen } = await web((_, response) => { sendJson(response, 1); }, certificate);
      const client = clientFor([port], { hosts: [`files.example.org:${port}`], resolve: () => Promise.resolve(['127.0.0.1']), ...(ca ? { ca } : {}) });
      await expect(client.json(`https://files.example.org:${port}/`)).rejects.toMatchObject({ kind: 'certificate' });
      expect(seen).toEqual([]);
    }
    const { port } = await web((_, response) => { sendJson(response, 1); }, good);
    expect(await clientFor([port], { hosts: [`files.example.org:${port}`], resolve: () => Promise.resolve(['127.0.0.1']), ca: good.cert }).json(`https://files.example.org:${port}/`)).toMatchObject({ value: 1 });
  });
  it('says in no error what stood in the address or the login', async () => {
    const { url, port } = await web(({ path }, response) => { if (path.startsWith('/500')) sendJson(response, SECRET, 500); else response.end(`<${SECRET}>`); });
    const client = clientFor([port], { login: login(port) });
    for (const path of ['/500', '/broken']) {
      const error = await client.json(`${url}${path}?key=${SECRET}`).then(() => null, (one: unknown) => one as Error);
      expect(error).toMatchObject({ host: '127.0.0.1' });
      expect(`${error?.message}${error?.stack}${JSON.stringify(error)}`).not.toContain(SECRET);
    }
  });
});

describe('a file', () => {
  const content = Buffer.alloc(300_000, 'file');
  const sha256 = createHash('sha256').update(content).digest('hex');
  it('is written as it is, and again from the start after a break', async () => {
    let round = 0;
    const { url, port } = await web((_, response) => {
      round += 1;
      response.writeHead(200, { 'content-length': String(content.length) });
      if (round < 3) { response.write(content.subarray(0, 200_000)); setTimeout(() => { response.destroy(); }, 20); } else response.end(content);
    });
    const to = join(folder, 'broken-off');
    expect(await clientFor([port]).save(url, to, 1_000_000)).toEqual({ size: content.length, sha256 });
    expect(readFileSync(to).equals(content)).toBe(true);
    expect(round).toBe(3);
  });
  it('is given up if it breaks off each time, is too long, silent or not there, and nothing of it stays', async () => {
    const { url, port, seen } = await web(({ path }, response) => {
      if (path === '/gone') { response.writeHead(410).end('expired'); return; }
      response.writeHead(200, path === '/silent' ? {} : { 'content-length': String(content.length) });
      response.write(content.subarray(0, 100_000));
      if (path === '/breaks') setTimeout(() => { response.destroy(); }, 10); else if (path !== '/silent') response.end(content.subarray(100_000));
    });
    const client = clientFor([port], { limits: { silentSeconds: 0.1 } });
    const to = join(folder, 'given-up');
    await expect(clientFor([port]).save(`${url}/breaks`, to, 1_000_000)).rejects.toMatchObject({ kind: 'unreachable' });
    expect(seen).toHaveLength(4);
    await expect(clientFor([port]).save(`${url}/long`, to, 299_999)).rejects.toMatchObject({ kind: 'tooLarge' });
    await expect(client.save(`${url}/silent`, to, 1_000_000)).rejects.toMatchObject({ kind: 'unreachable' });
    await expect(clientFor([port]).save(`${url}/gone`, to, 1_000_000)).rejects.toMatchObject({ kind: 'status', status: 410 });
    expect(existsSync(to)).toBe(false);
  });
  it('that can\'t be written is not the fault of the other server', async () => {
    const { url, port, seen } = await web((_, response) => { response.end('x'); });
    await expect(clientFor([port]).save(url, join(folder, 'no', 'such', 'folder'), 10)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(seen).toHaveLength(1);
  });
});
