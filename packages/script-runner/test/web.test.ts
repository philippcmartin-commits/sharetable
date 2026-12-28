import { afterEach, describe, expect, it } from 'vitest';
import type { ScriptCalls } from '../../shared/src/index.ts';
import { decodeUtf8, encodeUtf8 } from '../src/inside/web/utf8.ts';
import { Refusal, endRunners, runScript, valueOf } from './support/server.ts';

afterEach(endRunners);
type Fetch = ScriptCalls['fetch'];
const base64 = (text: string): string => Buffer.from(text).toString('base64');
const answer = (body: string, more: Partial<Fetch['answer']> = {}): Fetch['answer'] =>
  ({ status: 200, statusText: 'OK', url: 'https://example.com/final', redirected: true, headers: [['Content-Type', 'application/json'], ['X-Two', 'a'], ['x-two', 'b']], bodyBase64: base64(body), ...more });

describe('fetch', () => {
  it('sends address, method, headers and body', async () => {
    const run = await runScript(`
      await fetch('https://example.com/a b?c=ä');
      await fetch(new URL('https://example.com'), { method: 'post', headers: { 'X-Key': ' v ', Accept: 'a' }, body: JSON.stringify({ a: 'ü' }), redirect: 'manual' });
      await fetch('https://example.com', { method: 'PUT', body: new URLSearchParams({ a: '1 2', b: 'ä' }), headers: [['b', '1'], ['B', '2']] });
      await fetch('https://example.com', { method: 'PUT', body: new Uint16Array([1, 2]).subarray(1), headers: new Headers({ 'content-type': 'x/y' }) });
      await fetch(new Request('https://example.com', { method: 'PATCH', body: new Uint8Array([5]).buffer, headers: { a: '1' } }), { headers: { a: '2' } });`, { fetch: () => answer('') });
    expect(run.error).toBeNull();
    expect(run.calls.map((call) => call.ask)).toEqual([
      { url: 'https://example.com/a%20b?c=%C3%A4', method: 'GET', headers: [], bodyBase64: null, redirect: 'follow' },
      { url: 'https://example.com/', method: 'POST', headers: [['accept', 'a'], ['content-type', 'text/plain;charset=UTF-8'], ['x-key', 'v']], bodyBase64: base64('{"a":"ü"}'), redirect: 'manual' },
      { url: 'https://example.com/', method: 'PUT', headers: [['b', '1, 2'], ['content-type', 'application/x-www-form-urlencoded;charset=UTF-8']], bodyBase64: base64('a=1+2&b=%C3%A4'), redirect: 'follow' },
      { url: 'https://example.com/', method: 'PUT', headers: [['content-type', 'x/y']], bodyBase64: 'AgA=', redirect: 'follow' },
      { url: 'https://example.com/', method: 'PATCH', headers: [['a', '2']], bodyBase64: 'BQ==', redirect: 'follow' },
    ]);
  });
  it('gives an answer that is read once', async () => {
    const run = await runScript(`
      const response = await fetch('https://example.com');
      const copy = response.clone();
      const { ok, status, statusText, url, redirected, bodyUsed } = response;
      output.set('all', { ok, status, statusText, url, redirected, bodyUsed, type: response.headers.get('content-type'), two: response.headers.get('X-TWO'), none: response.headers.get('no'),
        json: await response.json(), used: response.bodyUsed, text: await copy.text(), kind: response instanceof Response });
      const bytes = await (await fetch('https://example.com')).arrayBuffer();
      output.set('bytes', [bytes instanceof ArrayBuffer, bytes.byteLength, [...new Uint8Array(bytes)].slice(0, 2)]);
      const missing = await fetch('https://example.com');
      output.set('missing', [missing.ok, missing.status]);
      for (const run of [() => response.text(), () => copy.clone(), () => missing.json(), () => missing.body, () => missing.blob()]) try { await run(); } catch (error) { console.log(error.name + ': ' + error.message); }`, {
      fetch: (_, call) => (call < 3 ? answer('\uFEFF{"a":["ü"]}') : answer('<html>', { status: 404, statusText: 'Not Found' })),
    });
    expect(run.error).toBeNull();
    expect(run.outputs['all']).toEqual({ ok: true, status: 200, statusText: 'OK', url: 'https://example.com/final', redirected: true, bodyUsed: false, type: 'application/json', two: 'a, b', none: null,
      json: { a: ['ü'] }, used: true, text: '{"a":["ü"]}', kind: true });
    expect(run.outputs['bytes']).toEqual([true, 15, [0xEF, 0xBB]]);
    expect(run.outputs['missing']).toEqual([false, 404]);
    expect(run.logs.map((text) => text.slice(0, 40))).toEqual(['TypeError: This body was read already. U', 'TypeError: This body was read already. U', 'SyntaxError: Unexpected token \'<\', "<htm', 'Error: Reading a body in parts isn\'t ava', 'Error: response.blob isn\'t available her']);
  });
  it('refuses what can\'t be sent, before it is sent', async () => {
    const run = await runScript(`
      const tries = [['/relative'], [], ['https://a.b', { body: 'x' }], ['https://a.b', { method: 'POST', body: { a: 1 } }], ['https://a.b', { method: 'A B' }], ['https://a.b', { headers: { 'a b': '1' } }],
        ['https://a.b', { headers: { a: 'x\\ny' } }], ['https://a.b', { redirect: 'no' }], ['https://a.b', { signal: {} }]];
      for (const given of tries) try { await fetch(...given); console.log('sent'); } catch (error) { console.log(error instanceof TypeError); }`);
    expect(run.logs).toEqual(Array(9).fill('true'));
    expect(run.calls).toEqual([]);
  });
  it('stops waiting when the signal says so, and the script can end without the answer', async () => {
    const run = await runScript(`
      const controller = new AbortController(); const heard = [];
      controller.signal.addEventListener('abort', (event) => heard.push(event.type)); controller.signal.onabort = () => heard.push('own');
      setTimeout(() => controller.abort(), 20);
      try { await fetch('https://a.b', { signal: controller.signal }); } catch (error) { console.log(error.name, error instanceof Error, heard.join()); }
      try { await fetch('https://a.b', { signal: controller.signal }); } catch (error) { console.log(error.name); }
      try { await fetch('https://a.b', { signal: AbortSignal.timeout(20) }); } catch (error) { console.log(error.name); }
      try { AbortSignal.abort('why').throwIfAborted(); } catch (reason) { console.log(reason); }
      try { new AbortSignal(); } catch (error) { console.log(error.message); }`, { fetch: () => new Promise(() => { /* never */ }) });
    expect(run).toMatchObject({ error: null, code: 0, logs: ['AbortError true own,abort', 'AbortError', 'TimeoutError', 'why', 'An AbortSignal comes from an AbortController'] });
    expect(run.calls).toHaveLength(2);
  });
  it('an address that can\'t be reached is an error with the words of the server', async () => {
    const run = await runScript('\nawait fetch("https://a.b");', { fetch: () => { throw new Refusal('unreachable', 'This address does not answer'); } });
    expect(run.error).toEqual({ name: 'Error', message: 'This address does not answer', line: 2, column: 7 });
  });
});

/** The same code here and there has to give the same. */
async function sameAsNode(body: string): Promise<void> {
  const here = await (new (Object.getPrototypeOf(async () => { /* only its kind */ }).constructor)(body) as () => Promise<unknown>)();
  expect(await valueOf(body)).toEqual(JSON.parse(JSON.stringify(here)));
}
it('addresses work as in Node', async () => {
  await sameAsNode(`
    const out = [];
    for (const given of [['https://Üser:p%20w@Example.com:443/a/../b c?x=1&y=ü#h'], ['../d?e', 'https://a.b/c/d/'], ['mailto:a@b.c'], ['http://[::1]:80/'], ['https://münchen.de']]) {
      const url = new URL(...given);
      out.push([url.href, url.origin, url.protocol, url.username, url.password, url.host, url.hostname, url.port, url.pathname, url.search, url.hash, String(url), JSON.stringify({ url })]);
    }
    const url = new URL('https://a.b/c?x=1&x=2&z=%F0%9F%98%80+%zz');
    url.searchParams.append('new', 'a&b=c ~!\\'()*'); url.searchParams.delete('x', '1'); out.push(url.href);
    url.port = '8080'; url.pathname = '/ü'; url.hash = 'top'; url.protocol = 'http'; url.hostname = 'c.d'; out.push(url.href);
    url.search = '?q=1'; out.push([...url.searchParams], url.searchParams.get('q'), url.searchParams.size);
    url.href = 'https://e.f/?r=2'; out.push(url.searchParams.get('r'), URL.canParse('nothing'), URL.canParse('/a', 'https://b.c'));
    try { url.href = 'nothing'; } catch (error) { out.push(error.name, url.href); }
    return out;`);
});
it('search parameters work as in Node', async () => {
  await sameAsNode(`
    const out = [];
    for (const init of ['?a=1&b=%20+&&c&=d&a=%C3%A4%ff', { x: 1, y: 'ü ' }, [['k', 'v'], ['k', 'w']], new URLSearchParams('z=1'), '\\uD800=1']) {
      const params = new URLSearchParams(init);
      out.push(params.toString(), [...params], [...params.keys()], [...params.values()], params.getAll('a'), params.get('no'), params.has('k', 'w'), params.size);
    }
    const params = new URLSearchParams('b=2&a=1&b=1&c=3'); params.sort(); params.set('b', 'only'); params.set('d', 4); params.delete('c');
    params.forEach((value, name) => out.push(name + value)); out.push(params.toString());
    return out;`);
});
it('texts, bytes, Base64 and copies work as in Node', async () => {
  await sameAsNode(`
    const out = []; const signs = 'aä€😀\\uD800x\\uFEFF';
    out.push([...new TextEncoder().encode(signs)], new TextDecoder().decode(new TextEncoder().encode(signs)), new TextDecoder().decode(new Uint8Array([0xEF, 0xBB, 0xBF, 65]).buffer));
    out.push(new TextDecoder('utf8', { ignoreBOM: true }).decode(new Uint8Array([0xEF, 0xBB, 0xBF, 65])).length, new TextDecoder().encoding);
    for (const run of [() => new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([255])), () => atob('a'), () => btoa('€'), () => structuredClone(() => 1), () => crypto.getRandomValues(new Uint8Array(65537))]) {
      try { run(); out.push('no error'); } catch (error) { out.push(error.name); }
    }
    out.push(btoa('hey\\xFF'), atob(' aGV5 /w== ').charCodeAt(3));
    const same = { a: 1 }; const value = { same, again: same, list: [1, , 3], date: new Date(5), map: new Map([[same, new Set([1])]]), pattern: /a/gi, bytes: new Float32Array([1.5]), big: 5n, none: undefined, error: new TypeError('x') };
    value.self = value;
    const copy = structuredClone(value);
    out.push(copy !== value, copy.self === copy, copy.same === copy.again, copy.same !== same, copy.list.length, 1 in copy.list, copy.date.getTime(), copy.map.get(copy.same).has(1), String(copy.pattern), copy.bytes[0], copy.bytes instanceof Float32Array,
      copy.map instanceof Map, copy.big === 5n, 'none' in copy, copy.error.message, copy.error instanceof Error);
    const random = crypto.getRandomValues(new Uint32Array(8));
    out.push(random.length, random.some((one) => one > 0), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(crypto.randomUUID()), new Set(Array.from({ length: 600 }, () => crypto.randomUUID())).size);
    return out;`);
});
it('reads broken UTF-8 as Node does', () => {
  const node = new TextDecoder('utf-8', { ignoreBOM: true });
  const interesting = [0x00, 0x41, 0x7F, 0x80, 0x8F, 0x90, 0x9F, 0xA0, 0xBF, 0xC0, 0xC2, 0xDF, 0xE0, 0xE1, 0xED, 0xEF, 0xF0, 0xF1, 0xF4, 0xF5, 0xFF];
  let seed = 7;
  const next = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  for (let round = 0; round < 20_000; round += 1) {
    const bytes = Uint8Array.from({ length: 1 + (next() >> 8) % 7 }, () => interesting[(next() >> 8) % interesting.length] ?? 0);
    if (decodeUtf8(bytes) !== node.decode(bytes)) expect([...bytes]).toBe('read as Node does');
  }
  const long = 'aä€😀'.repeat(5000);
  expect(decodeUtf8(encodeUtf8(long))).toBe(long);
});
