import { once } from 'node:events';
import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { connect } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { PageServer } from '../../src/window/server.ts';
import type { Asked, News, Pages } from '../../src/window/server.ts';

const open: PageServer[] = [];
afterEach(() => { for (const one of open.splice(0)) one.close(); });

async function serve({ isBusy = false, gone = 80, first = 5000, news = null as News | null } = {}) {
  const asked: Asked[] = [];
  const pages: Pages & { isBusy: boolean } = { isBusy, newsFor: () => news, answer: (one) => { asked.push(one); return one.path === '/none' ? null : one.method === 'POST' ? { to: '/next' } : { page: `page ${one.path}` }; } };
  const server = await PageServer.start(pages, { gone, first });
  open.push(server);
  const entrance = new URL(server.newWindow());
  return { server, pages, asked, entrance, port: Number(entrance.port) };
}
interface Got { status: number; text: string; headers: IncomingMessage['headers'] }
function get(url: URL | string, { method = 'GET', headers = {}, body }: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Got> {
  return new Promise((resolve, reject) => {
    request(url, { method, headers, agent: false }, (response) => {
      let text = '';
      response.on('data', (part) => { text += String(part); }).on('end', () => { resolve({ status: response.statusCode ?? 0, text, headers: response.headers }); });
    }).on('error', reject).end(body);
  });
}
/** Goes in through the entrance, as the browser does. */
async function enter(entrance: URL): Promise<URL> { return new URL((await get(entrance)).headers.location ?? '', entrance); }
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

it('lets the first one in who has the address, and nobody after that', async () => {
  const { entrance, server } = await serve();
  const inside = await enter(entrance);
  expect(inside.pathname).toMatch(/^\/[\w-]{32}\/$/);
  expect(inside.pathname).not.toContain(entrance.pathname.slice(1));
  expect((await get(inside)).text).toBe('page /');
  expect((await get(entrance)).status).toBe(404);
  // The app brings its window back: with a new address, to the same pages.
  expect((await enter(new URL(server.newWindow()))).href).toBe(inside.href);
});
it('answers the same to everybody without the secret', async () => {
  const { entrance, asked } = await serve();
  const inside = await enter(entrance);
  const wrong = ['/', '/live', '/x/', `${inside.pathname.slice(0, -2)}/`, `/${'A'.repeat(32)}/`, `${inside.pathname.toUpperCase()}`, `/${'A'.repeat(32)}/style.css`];
  const answers = await Promise.all(wrong.map((path) => get(new URL(path, entrance))));
  expect(new Set(answers.map(({ status, text }) => `${status} ${text}`)).size).toBe(1);
  expect(answers[0]?.status).toBe(404);
  expect((await get(new URL('none', inside))).text).toBe(answers[0]?.text);
  expect(asked.map(({ path }) => path)).toEqual(['/none']);
});
it('answers only under its own address', async () => {
  const { entrance, asked, port } = await serve();
  const inside = await enter(entrance);
  for (const host of ['evil.example', `evil.example:${port}`, `localhost:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`]) expect((await get(inside, { headers: { host } })).status, host).toBe(404);
  expect(asked).toEqual([]);
});
it('takes a form only from its own pages', async () => {
  const { entrance, asked } = await serve();
  const inside = await enter(entrance);
  const send = (headers: Record<string, string>, body = 'use=me') => get(new URL('data', inside), { method: 'POST', headers: { ...FORM, ...headers }, body });
  for (const origin of ['https://evil.example', 'null', 'http://localhost', entrance.origin.replace('127.0.0.1', 'localhost'), entrance.origin.replace('http:', 'https:')]) expect((await send({ origin })).status, origin).toBe(404);
  expect((await send({})).status).toBe(404);
  expect((await get(inside, { headers: { origin: 'https://evil.example' } })).status).toBe(404);
  expect((await send({ origin: entrance.origin, 'content-type': 'text/plain' })).status).toBe(404);
  expect((await send({ origin: entrance.origin }, `use=${'x'.repeat(20_000)}`)).status).toBe(404);
  expect(asked).toEqual([]);
  const answer = await send({ origin: entrance.origin });
  expect([answer.status, answer.headers.location]).toEqual([303, `${inside.pathname}next`]);
  expect(asked[0]?.form.get('use')).toBe('me');
});
it('listens on this computer only', async () => {
  const { port } = await serve();
  const outside = Object.values(networkInterfaces()).flat().find((one) => one?.family === 'IPv4' && !one.internal)?.address;
  if (outside === undefined) return;
  const socket = connect(port, outside);
  const end = await new Promise((done) => { socket.on('connect', () => { done('open'); }).on('error', () => { done('closed'); }); });
  socket.destroy();
  expect(end).toBe('closed');
});
it('keeps other pages, frames and stores away', async () => {
  const { headers } = await get(await enter((await serve()).entrance));
  expect(headers['content-security-policy']).toContain("default-src 'none'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect([headers['cache-control'], headers['referrer-policy'], headers['access-control-allow-origin']]).toEqual(['no-store', 'same-origin', undefined]);
});

const CODE = 'http://localhost:4300/setup?for=me#code-for-the-first';
it('leads a browser to another address, once, without that address in its own', async () => {
  const { server, entrance, asked } = await serve();
  const taken: string[] = [];
  const [first, second] = [server.wayTo(CODE, () => { taken.push('first'); }), server.wayTo('https://studio.local:4343', () => { taken.push('second'); }, false)];
  expect([first, second].join()).not.toMatch(/code|studio|setup/);
  // Nobody uses it up by only looking, from a website, or with another path.
  for (const [url, options] of [[first, { method: 'HEAD' }], [first, { headers: { host: 'evil.example' } }], [first, { headers: { origin: 'https://evil.example' } }], [`${first}/`, {}], [`${first}/x`, {}]] as const) expect((await get(url, options)).status).toBe(404);
  expect(taken).toEqual([]);
  const { status, headers, text } = await get(first);
  expect([status, headers.location, headers['cache-control'], headers['referrer-policy'], text]).toEqual([303, CODE, 'no-store', 'same-origin', '']);
  expect([(await get(first)).status, (await get(second)).headers.location, taken]).toEqual([404, 'https://studio.local:4343/', ['first', 'second']]);
  // It opens nothing here.
  expect([asked, (await get(entrance)).status]).toEqual([[], 303]);
  for (const bad of ['file:///C:/x.exe', 'javascript:alert(1)', '']) expect(() => server.wayTo(bad, () => {}), bad).toThrow();
});
/** A page that is open: keeps its connection until it is closed. */
async function openPage(inside: URL): Promise<{ close(): void; heard: () => string }> {
  const call = request(new URL('live?on=waiting', inside), { agent: false }).end();
  const [response] = await once(call, 'response') as [IncomingMessage];
  let heard = '';
  response.on('data', (part) => { heard += String(part); }).on('error', () => {});
  call.on('error', () => {});
  return { close: () => { call.destroy(); }, heard: () => heard };
}
const wait = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
const isOver = (server: PageServer, ms: number): Promise<boolean> => Promise.race([server.ended.then(() => true), wait(ms).then(() => false)]);

it('ends with its window, but not while the next page is loading', async () => {
  const { entrance, server } = await serve({ gone: 250 });
  const inside = await enter(entrance);
  const first = await openPage(inside);
  expect(await isOver(server, 400)).toBe(false);
  first.close();
  await wait(60);
  const second = await openPage(inside);
  expect(await isOver(server, 400)).toBe(false);
  second.close();
  expect(await isOver(server, 1500)).toBe(true);
  expect(server.wasSeen).toBe(true);
});
it('ends if no browser ever comes', async () => {
  const { server } = await serve({ first: 60 });
  expect([await isOver(server, 1500), server.wasSeen]).toEqual([true, false]);
});
it('waits as long for a window that is brought back as for the first one', async () => {
  const { entrance, server } = await serve({ first: 700, gone: 80 });
  (await openPage(await enter(entrance))).close();
  await wait(20);
  const again = new URL(server.newWindow());
  expect(await isOver(server, 350)).toBe(false);
  const page = await openPage(await enter(again));
  page.close();
  // Nothing is awaited any more.
  expect(await isOver(server, 350)).toBe(true);
});
it('stays for a browser that was started, also after its own window was closed, but not for an address that somebody may copy', async () => {
  const { entrance, server } = await serve({ first: 1500, gone: 80 });
  server.wayTo(CODE, () => {}, false);
  const way = server.wayTo(CODE, () => {});
  (await openPage(await enter(entrance))).close();
  expect(await isOver(server, 500)).toBe(false);
  expect((await get(way)).headers.location).toBe(CODE);
  expect(await isOver(server, 600)).toBe(true);
});
it('does not wait for a browser for ever, and leads nobody on after that', async () => {
  const { entrance, server } = await serve({ first: 300, gone: 80 });
  const page = await openPage(await enter(entrance));
  const way = server.wayTo(CODE, () => {});
  await wait(350);
  expect((await get(way)).status).toBe(404);
  server.wayTo(CODE, () => {});
  page.close();
  expect(await isOver(server, 1500)).toBe(true);
});
it('finishes what it is doing after the window was closed', async () => {
  const { entrance, server, pages } = await serve({ isBusy: true });
  (await openPage(await enter(entrance))).close();
  expect(await isOver(server, 400)).toBe(false);
  pages.isBusy = false;
  expect(await isOver(server, 1500)).toBe(true);
});
it('tells a page what is new, also what it missed while it was loading', async () => {
  const { entrance, server } = await serve({ news: { say: 'Installing' } });
  const inside = await enter(entrance);
  const page = await openPage(inside);
  server.tell({ to: '/firewall' });
  // Only for a page that shows something else.
  server.tell({ to: '/opened' }, 'opened-waiting');
  server.tell({ say: 'Nearly' }, 'waiting');
  await wait(60);
  expect(page.heard().match(/data: .*/g)).toEqual(['data: {"say":"Installing"}', `data: {"go":"${inside.pathname}firewall"}`, 'data: {"say":"Nearly"}']);
});
