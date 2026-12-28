import { spawn } from 'node:child_process';
import { brotliCompressSync, constants, deflateRawSync, deflateSync, gzipSync } from 'node:zlib';
import { DEFAULT_SCRIPT_LIMITS } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { certificateFor } from '../mail/certificate.ts';
import { pause } from './world.ts';
import { fetchTo, web } from './web.ts';

const REFUSED = /is this computer, in the local network, or another special address/;

describe('a request', () => {
  it('arrives as the script wrote it, and the answer comes back whole', async () => {
    const { url, port, seen } = await web((_, response) => { response.writeHead(201, 'Made', [['X-One', '1'], ['Set-Cookie', 'a=1'], ['Set-Cookie', 'b=2']] as never).end('Grüße'); });
    const answer = await fetchTo([port])(`${url}/a%20b?c=ä#part`, { method: 'post', headers: [['Content-Type', 'text/plain'], ['X-Two', 'a'], ['x-two', 'b'], ['User-Agent', 'mine']], body: 'Hällo' });
    expect(seen).toMatchObject([{ method: 'POST', path: '/a%20b?c=%C3%A4', body: 'Hällo', headers: { host: `127.0.0.1:${port}`, 'content-type': 'text/plain', 'content-length': '6', 'x-two': 'a, b', 'user-agent': 'mine', 'accept-encoding': 'gzip, deflate, br', connection: 'close' } }]);
    expect(answer).toMatchObject({ status: 201, statusText: 'Made', url: `${url}/a%20b?c=%C3%A4`, redirected: false, text: 'Grüße' });
    expect(answer.headers).toEqual(expect.arrayContaining([['x-one', '1'], ['set-cookie', 'a=1'], ['set-cookie', 'b=2']]));
  });
  it('gives errors of the other server as answers', async () => {
    const { url, port } = await web((_, response) => { response.writeHead(404).end('gone'); });
    expect(await fetchTo([port])(url)).toMatchObject({ status: 404, text: 'gone' });
  });
  it.each(['Host', 'transfer-encoding', 'Upgrade', 'TE', 'Trailer', 'Expect'])('can\'t set the header %s', async (name) => {
    const { url, port, seen } = await web((_, response) => { response.end(); });
    await expect(fetchTo([port])(url, { headers: [[name, 'x']] })).rejects.toThrow(`Scripts can't set the header “${name.toLowerCase()}”`);
    expect(seen).toEqual([]);
  });
  it('leaves out headers that the server sets itself', async () => {
    const { url, port, seen } = await web((_, response) => { response.end(); });
    await fetchTo([port])(url, { method: 'POST', body: 'four', headers: [['Content-Length', '999'], ['Connection', 'keep-alive, X-Two'], ['Keep-Alive', '9'], ['Accept-Encoding', 'zstd']] });
    expect(seen).toMatchObject([{ body: 'four', headers: { 'content-length': '4', connection: 'close', 'accept-encoding': 'gzip, deflate, br' } }]);
    expect(seen[0]?.headers['keep-alive']).toBeUndefined();
  });
  it.each([['X-A', 'a\r\nHost: other'], ['X-A', 'a\nb'], ['X-A', 'a\0b'], ['X-A', 'a\u010ab'], ['X A', 'a'], ['X-A\r\nX-B', 'a'], ['', 'a'], ['X:A', 'a']])('has no line breaks or other tricks in the header %j: %j', async (name, value) => {
    const { url, port, seen } = await web((_, response) => { response.end(); });
    await expect(fetchTo([port])(url, { headers: [[name, value]] })).rejects.toThrow(/header/);
    expect(seen).toEqual([]);
  });
  it('has a known method, a body only where one belongs, and not a too large one', async () => {
    const { url, port, seen } = await web((_, response) => { response.end(); });
    const go = fetchTo([port]);
    for (const method of ['CONNECT', 'TRACE', 'GET / HTTP/1.1\r\nX: ', '']) await expect(go(url, { method })).rejects.toThrow('can\'t use this method');
    await expect(go(url, { body: 'x' })).rejects.toThrow('can\'t have a body');
    await expect(go(url, { method: 'POST', body: 'x'.repeat(5_000_001) })).rejects.toThrow('larger than 5 MB');
    expect(seen).toEqual([]);
    await go(url, { method: 'POST', body: 'x'.repeat(5_000_000) });
    expect(seen[0]?.body.length).toBe(5_000_000);
  });
  it('counts, also when it fails, and stops at the limit', async () => {
    const { url, port, seen } = await web((_, response) => { response.end(); });
    const go = fetchTo([port], { limits: { ...DEFAULT_SCRIPT_LIMITS, fetches: 2 } });
    await expect(go('http://localhost/')).rejects.toThrow(REFUSED);
    await go(url);
    await expect(go(url)).rejects.toThrow('can use “fetch” 2 times in one run');
    expect(seen).toHaveLength(1);
  });
});

describe('the way to the other server', () => {
  it('looks up only two names at once for all scripts, because a slow one holds up more than scripts', async () => {
    let [now, most] = [0, 0];
    const resolve = async () => { now += 1; most = Math.max(most, now); await pause(20); now -= 1; return []; };
    await Promise.allSettled(Array.from({ length: 8 }, (_, nr) => fetchTo([], { resolve, baseId: `app${nr}` })('http://nowhere.example/')));
    expect(most).toBe(2);
    most = 0;
    await Promise.allSettled(Array.from({ length: 4 }, () => fetchTo([], { resolve })('http://nowhere.example/')));
    expect(most).toBe(1);
  });
  it('lets the names that nobody answers for in one base hold up no other base', async () => {
    let answer = (): void => undefined;
    const limits = { ...DEFAULT_SCRIPT_LIMITS, fetchSeconds: 1 };
    const silent = { limits, baseId: 'appSilent', resolve: () => new Promise<string[]>((resolve) => { answer = () => { resolve([]); }; }) };
    await Promise.allSettled(Array.from({ length: 5 }, () => fetchTo([], silent)('http://slow.example/')));
    await expect(fetchTo([], { limits, baseId: 'appOther', resolve: () => Promise.resolve([]) })('http://nowhere.example/')).rejects.toThrow('There is no address');
    answer();
  });
  it('looks a name up once and connects to the address that was checked, whatever the name means a moment later', async () => {
    const { port, seen } = await web((_, response) => { response.end('ok'); });
    let asked = 0;
    const resolve = () => { asked += 1; return Promise.resolve([asked === 1 ? '127.0.0.1' : '10.0.0.1']); };
    expect(await fetchTo([port], { resolve })(`http://changing.example:${port}/`)).toMatchObject({ text: 'ok' });
    expect(asked).toBe(1);
    expect(seen[0]?.headers.host).toBe(`changing.example:${port}`);
  });
  it('is refused when the name leads here and no exception fits, without connecting', async () => {
    const { port, connections } = await web((_, response) => { response.end('ok'); });
    await expect(fetchTo([port + 1], { resolve: () => Promise.resolve(['127.0.0.1']) })(`http://evil.example:${port}/`)).rejects.toThrow(REFUSED);
    await expect(fetchTo([])(`http://127.0.0.1:${port}/`)).rejects.toThrow(REFUSED);
    expect(connections()).toBe(0);
  });
  it('is encrypted with a certificate that is checked against the name', async () => {
    const certificate = certificateFor('good.example');
    const { port, seen } = await web((_, response) => { response.end('safe'); }, certificate);
    const resolve = () => Promise.resolve(['127.0.0.1']);
    expect(await fetchTo([port], { resolve, ca: certificate.cert })(`https://good.example:${port}/`)).toMatchObject({ text: 'safe' });
    await expect(fetchTo([port], { resolve, ca: certificate.cert })(`https://other.example:${port}/`)).rejects.toThrow(/certificate of “other\.example” is not valid \(ERR_TLS_CERT_ALTNAME_INVALID\)/);
    await expect(fetchTo([port], { ca: certificate.cert })(`https://127.0.0.1:${port}/`)).rejects.toThrow(/not valid/);
    await expect(fetchTo([port], { resolve })(`https://good.example:${port}/`)).rejects.toThrow(/not valid/);
    expect(seen).toHaveLength(1);
  });
  it('checks certificates also if the environment says otherwise', async () => {
    const { port, seen } = await web((_, response) => { response.end('safe'); }, certificateFor('good.example'));
    process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';
    try { await expect(fetchTo([port], { resolve: () => Promise.resolve(['127.0.0.1']) })(`https://good.example:${port}/`)).rejects.toThrow(/not valid/); } finally { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; }
    expect(seen).toEqual([]);
  });
  it('says in words what went wrong', async () => {
    const { url, port } = await web((_, response) => { response.socket?.destroy(); });
    await expect(fetchTo([port])(url)).rejects.toThrow('ended the connection before the answer was complete');
    await expect(fetchTo([1])('http://127.0.0.1:1/')).rejects.toThrow('“127.0.0.1” refused the connection.');
    const plain = await web((_, response) => { response.end(); });
    await expect(fetchTo([plain.port])(`https://127.0.0.1:${plain.port}/`)).rejects.toThrow('No secure connection');
  });
});

describe('the answer', () => {
  const big = 'x'.repeat(100_000);
  it.each([['gzip', gzipSync(big)], ['x-gzip', gzipSync(big)], ['deflate', deflateSync(big)], ['deflate', deflateRawSync(big)], ['br', brotliCompressSync(big)], ['gzip, br', brotliCompressSync(gzipSync(big))], ['identity', Buffer.from(big)], ['GZIP', gzipSync(big)]])('is unpacked from %s', async (encoding, body) => {
    const { url, port } = await web((_, response) => { response.setHeader('content-encoding', encoding); response.setHeader('x-kept', '1'); response.end(body); });
    const answer = await fetchTo([port])(url);
    expect(answer.text === big).toBe(true);
    expect(answer.headers).toContainEqual(['x-kept', '1']);
    if (encoding !== 'identity') expect(answer.headers.map(([name]) => name)).not.toContain('content-encoding');
  });
  it('stays as it is when its packing is unknown, and has no body where none belongs', async () => {
    const { url, port } = await web(({ path, method }, response) => { response.writeHead(path === '/none' ? 204 : 200, { 'content-encoding': path === '/zstd' ? 'zstd' : 'gzip' }); response.end(path === '/zstd' && method === 'GET' ? 'bytes' : undefined); });
    const go = fetchTo([port]);
    expect(await go(`${url}/zstd`)).toMatchObject({ text: 'bytes' });
    expect(await go(`${url}/none`)).toMatchObject({ status: 204, text: '' });
    expect(await go(`${url}/`, { method: 'HEAD' })).toMatchObject({ status: 200, text: '' });
    expect(await go(`${url}/empty`)).toMatchObject({ status: 200, text: '' });
  });
  it('is refused when it is packed wrongly', async () => {
    const { url, port } = await web((_, response) => { response.setHeader('content-encoding', 'gzip'); response.end('no gzip at all'); });
    await expect(fetchTo([port])(url)).rejects.toThrow('is packed wrongly');
  });
  it.each(['gzip', 'br', 'gzip, gzip', 'deflate'])('may be 10 MB after unpacking and no more, however small it was: %s', async (encoding) => {
    const pack = (size: number) => encoding.split(', ').reduce((body, name) => (name === 'br' ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 3 } }) : name === 'deflate' ? deflateSync(body) : gzipSync(body)), Buffer.alloc(size));
    const [fits, over, bomb] = [pack(10_000_000), pack(10_000_001), pack(100_000_000)];
    const { url, port } = await web(({ path }, response) => { response.setHeader('content-encoding', encoding); response.end(path === '/bomb' ? bomb : path === '/over' ? over : fits); });
    expect((await fetchTo([port])(url)).text.length).toBe(10_000_000);
    await expect(fetchTo([port])(`${url}/over`)).rejects.toThrow('larger than 10 MB');
    const before = process.memoryUsage().rss;
    await expect(fetchTo([port])(`${url}/bomb`)).rejects.toThrow('larger than 10 MB');
    expect(process.memoryUsage().rss - before).toBeLessThan(80_000_000);
  });
  it('is cut off when it never ends, and the connection with it', async () => {
    let closed = 0;
    const { url, port } = await web(({ path }, response) => {
      // Packed without any content: nothing comes out, but it goes on for ever.
      const part = path === '/empty' ? gzipSync('') : Buffer.alloc(65_536);
      if (path === '/empty') response.setHeader('content-encoding', 'gzip');
      const more = (): void => { while (!response.destroyed && response.write(part)); };
      response.on('drain', more).on('close', () => { closed += 1; });
      more();
    });
    await expect(fetchTo([port])(url)).rejects.toThrow('larger than 10 MB');
    await pause(100);
    expect(closed).toBe(1);
  });
  it('has to be complete in time, and a slow one is no way around', async () => {
    const { url, port } = await web(({ path }, response) => { if (path !== '/silent') { response.write('a'); const timer = setInterval(() => { response.write('a'); }, 100); response.on('close', () => { clearInterval(timer); }); } });
    const go = fetchTo([port], { limits: { ...DEFAULT_SCRIPT_LIMITS, fetchSeconds: 1 } });
    for (const path of ['/silent', '/drops']) {
      const begin = performance.now();
      await expect(go(url + path)).rejects.toThrow('“127.0.0.1” did not answer completely within 1 seconds.');
      expect(performance.now() - begin).toBeLessThan(1500);
    }
    await expect(fetchTo([], { limits: { ...DEFAULT_SCRIPT_LIMITS, fetchSeconds: 1 }, baseId: 'appSlow', resolve: () => new Promise(() => undefined) })('http://slow.example/')).rejects.toThrow('did not answer completely');
  });
  it('ends when the script does', async () => {
    let closed = 0;
    const { url, port, seen } = await web((_, response) => { response.on('close', () => { closed += 1; }); });
    const stop = new AbortController();
    const going = fetchTo([port])(url, {}, stop.signal);
    going.catch(() => undefined);
    while (seen.length === 0) await pause(5);
    stop.abort(new Error('over'));
    await expect(going).rejects.toThrow('over');
    await pause(50);
    expect(closed).toBe(1);
  });
});

describe('a proxy', () => {
  it('named in the environment is not used, because it would look up the name itself', async () => {
    const proxy = await web((_, response) => { response.end('proxy'); });
    const { url, port } = await web((_, response) => { response.end('direct'); });
    const code = `import { send } from ${JSON.stringify(new URL('../../src/outgoing/request.ts', import.meta.url).href)};
      const url = new URL(${JSON.stringify(url)});
      const plain = await (await fetch(url)).text();
      const answer = await send({ url, method: 'GET', headers: [], body: null }, '127.0.0.1', new AbortController().signal);
      console.log(plain, Buffer.concat(await answer.toArray()).toString());`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { SystemRoot: process.env['SystemRoot'], NODE_USE_ENV_PROXY: '1', HTTP_PROXY: proxy.url, http_proxy: proxy.url } });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { said += String(data); });
    await new Promise((resolve) => { child.on('close', resolve); });
    // The first word shows that the proxy would be used.
    expect(said.trim()).toBe('proxy direct');
    expect(port).not.toBe(proxy.port);
  });
});
