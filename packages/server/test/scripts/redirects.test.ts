import { describe, expect, it } from 'vitest';
import { fetchTo, web } from './web.ts';

/** A server that sends on from "/status/target", and answers everything else. */
const sendingOn = (to: () => string, status = 302) => web(({ path }, response) => { if (path.startsWith('/on')) response.writeHead(status, { location: to() }).end('ignored'); else response.end('arrived'); });
const REFUSED = /is this computer, in the local network, or another special address/;

describe('redirects', () => {
  it.each([[301, 'POST', 'GET'], [302, 'POST', 'GET'], [303, 'POST', 'GET'], [303, 'PUT', 'GET'], [301, 'PUT', 'PUT'], [302, 'DELETE', 'DELETE'], [307, 'POST', 'POST'], [308, 'POST', 'POST'], [303, 'HEAD', 'HEAD'], [302, 'HEAD', 'HEAD']])('with %i turn %s into %s, as in browsers', async (status, method, becomes) => {
    const { url, port, seen } = await sendingOn(() => '/there?x=1', status);
    const sends = method !== 'HEAD' && method !== 'DELETE';
    const answer = await fetchTo([port])(`${url}/on`, { method, headers: [['Content-Type', 'text/plain'], ['X-Mine', '1'], ['Authorization', 'key']], ...(sends ? { body: 'data' } : {}) });
    expect(answer).toMatchObject({ status: 200, url: `${url}/there?x=1`, redirected: true });
    const keeps = method === becomes;
    expect(seen[1]).toMatchObject({ method: becomes, body: keeps && sends ? 'data' : '', headers: { 'x-mine': '1', authorization: 'key' } });
    expect(seen[1]?.headers['content-type']).toBe(keeps ? 'text/plain' : undefined);
    if (!keeps) expect(seen[1]?.headers['content-length']).toBeUndefined();
  });
  it('are checked again: none leads to this computer or the local network', async () => {
    const secret = await web((_, response) => { response.end('inside'); });
    for (const target of [`http://127.0.0.1:${secret.port}/`, `http://localhost:${secret.port}/`, 'http://169.254.169.254/latest', `http://[::ffff:127.0.0.1]:${secret.port}/`, `//127.0.0.1:${secret.port}/`, 'http://inside.example/']) {
      const { url, port } = await sendingOn(() => target);
      await expect(fetchTo([port], { resolve: () => Promise.resolve(['10.0.0.1']) })(`${url}/on`)).rejects.toThrow(REFUSED);
    }
    expect(secret.connections()).toBe(0);
  });
  it('lead nowhere else than to http and https, and to no password', async () => {
    for (const [target, words] of [['file:///C:/x', 'http:// or https://'], ['http://a:b@example.com/', 'user or password'], ['http://0x7f.1/', 'four numbers'], ['http://', 'complete address']] as const) {
      const { url, port } = await sendingOn(() => target);
      await expect(fetchTo([port])(`${url}/on`)).rejects.toThrow(words);
    }
  });
  it('to the file of a record are not answered from the disk', async () => {
    const { url, port } = await sendingOn(() => 'http://localhost:4300/api/v1/bases/appAAAAAAAAAAAAAA/tables/tblAAAAAAAAAAAAAA/records/recAAAAAAAAAAAAAA/fields/fldAAAAAAAAAAAAAA/attachments/attAAAAAAAAAAAAAA');
    await expect(fetchTo([port])(`${url}/on`)).rejects.toThrow(REFUSED);
  });
  it('don\'t take passwords and cookies along to another origin, also not back again', async () => {
    const other = await sendingOn(() => `${first.url}/end`);
    const first = await web(({ path }, response) => { if (path === '/on') response.writeHead(307, { location: `${other.url}/on` }).end(); else response.end('arrived'); });
    const headers: [string, string][] = [['Authorization', 'key'], ['Cookie', 'a=1'], ['Cookie', 'b=2'], ['Proxy-Authorization', 'key'], ['X-Api-Key', 'key'], ['Accept-Language', 'de']];
    expect(await fetchTo([first.port, other.port])(`${first.url}/on`, { headers })).toMatchObject({ text: 'arrived' });
    expect(first.seen[0]?.headers).toMatchObject({ authorization: 'key', cookie: 'a=1; b=2', 'proxy-authorization': 'key' });
    for (const { headers: got } of [...other.seen, first.seen[1]!]) {
      expect(got['accept-language']).toBe('de');
      for (const name of ['authorization', 'cookie', 'proxy-authorization', 'x-api-key']) expect(got[name]).toBeUndefined();
    }
  });
  it.each([307, 308, 301])('don\'t take what was sent along to another origin: %i', async (status) => {
    const other = await web((_, response) => { response.end('arrived'); });
    const { url, port } = await sendingOn(() => `${other.url}/there`, status);
    const sent = fetchTo([port, other.port])(`${url}/on`, { method: 'PUT', body: '{"api_key":"sk_live_1234567890"}' });
    await expect(sent).rejects.toThrow('goes to no other server than the one it names');
    expect(other.seen).toHaveLength(0);
  });
  it('are followed ten times and no more', async () => {
    let left = 10;
    const { url, port, seen } = await web(({ path }, response) => { if (left > 0 || path === '/ever') { left -= 1; response.writeHead(302, { location: path }).end(); } else response.end('arrived'); });
    expect(await fetchTo([port])(`${url}/`)).toMatchObject({ text: 'arrived', redirected: true });
    expect(seen).toHaveLength(11);
    await expect(fetchTo([port])(`${url}/ever`)).rejects.toThrow('more than 10 times');
    expect(seen).toHaveLength(22);
  });
  it('are given back, or an error, if the script wants that', async () => {
    const { url, port, seen } = await sendingOn(() => '/there');
    expect(await fetchTo([port])(`${url}/on`, { redirect: 'manual' })).toMatchObject({ status: 302, redirected: false, text: 'ignored', headers: expect.arrayContaining([['location', '/there']]) });
    await expect(fetchTo([port])(`${url}/on`, { redirect: 'error' })).rejects.toThrow('leads on to another address');
    expect(seen).toHaveLength(2);
  });
  it('without an address, and other numbers, are plain answers', async () => {
    const { url, port } = await web(({ path }, response) => { response.writeHead(path === '/304' ? 304 : 302, path === '/304' ? { location: '/x' } : {}).end(); });
    expect((await fetchTo([port])(url)).status).toBe(302);
    expect((await fetchTo([port])(`${url}/304`)).status).toBe(304);
  });
});
