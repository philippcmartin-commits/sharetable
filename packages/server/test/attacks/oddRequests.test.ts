import { connect } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { studio } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';

let s: Studio;
beforeEach(async () => { s = await studio(); });
const open = new Set<ReturnType<typeof connect>>();
afterEach(() => { for (const socket of open) socket.destroy(); open.clear(); });
/** Sends exactly these bytes to the own test server and hands back what comes within a second. */
const raw = (text: string, waitMs = 1000): Promise<string> => new Promise((resolve) => {
  const url = new URL(s.running.url);
  const socket = connect(Number(url.port), url.hostname, () => { socket.write(text); });
  open.add(socket);
  let got = '';
  const timer = setTimeout(() => { socket.destroy(); resolve(got); }, waitMs);
  socket.on('data', (part) => { got += String(part); });
  socket.on('error', () => { got += '[error]'; });
  socket.on('close', () => { clearTimeout(timer); resolve(got); });
});
const host = () => new URL(s.running.url).host;
const status = (answer: string) => answer.split('\r\n')[0];

describe('odd requests', () => {
  it.each([
    ['another host', () => `GET /api/v1/session HTTP/1.1\r\nHost: evil.test\r\nConnection: close\r\n\r\n`],
    ['two hosts', () => `GET /api/v1/session HTTP/1.1\r\nHost: ${host()}\r\nHost: evil.test\r\nConnection: close\r\n\r\n`],
    ['no host', () => `GET /api/v1/session HTTP/1.1\r\nConnection: close\r\n\r\n`],
    ['a whole address with another host', () => `GET http://evil.test/api/v1/session HTTP/1.1\r\nHost: evil.test\r\nConnection: close\r\n\r\n`],
    ['TRACE', () => `TRACE / HTTP/1.1\r\nHost: ${host()}\r\nX-Secret: abc\r\nConnection: close\r\n\r\n`],
    ['CONNECT', () => `CONNECT other.test:80 HTTP/1.1\r\nHost: ${host()}\r\nConnection: close\r\n\r\n`],
    ['length and chunks', () => `POST /api/v1/session HTTP/1.1\r\nHost: ${host()}\r\nContent-Length: 4\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n0\r\n\r\n`],
  ])('are refused: %s', async (_, text) => {
    const answer = await raw(text());
    expect(status(answer)).not.toMatch(/ 2\d\d /);
    expect(answer).not.toContain('X-Secret');
    // It still works afterwards.
    expect((await s.send('ada', 'GET', '/session')).status).toBe(200);
  });
  it('a sign-in from another page is refused, whatever kind of body it sends', async () => {
    const body = JSON.stringify({ email: 'ada@example.org', password: 'x' });
    for (const [origin, type] of [['http://evil.test', 'application/json'], ['null', 'application/json'], ['http://evil.test', 'text/plain'], ['http://evil.test', 'application/x-www-form-urlencoded']]) {
      const answer = await raw(`POST /api/v1/session HTTP/1.1\r\nHost: ${host()}\r\nOrigin: ${origin}\r\nContent-Type: ${type}\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`);
      expect([origin, type, status(answer)]).toEqual([origin, type, expect.stringMatching(/ (400|403|404|415) /)]);
    }
  });
  it('X-Forwarded headers without a proxy setting change nothing', async () => {
    const plain = await raw(`GET /api/v1/session HTTP/1.1\r\nHost: ${host()}\r\nConnection: close\r\n\r\n`);
    const forwarded = await raw(`GET /api/v1/session HTTP/1.1\r\nHost: ${host()}\r\nX-Forwarded-Host: evil.test\r\nX-Forwarded-Proto: https\r\nX-Forwarded-For: 1.2.3.4\r\nForwarded: host=evil.test\r\nConnection: close\r\n\r\n`);
    expect(status(forwarded)).toBe(status(plain));
    expect(forwarded).not.toContain('evil.test');
    const evil = await raw(`GET /api/v1/session HTTP/1.1\r\nHost: evil.test\r\nX-Forwarded-Host: ${host()}\r\nConnection: close\r\n\r\n`);
    expect(status(evil)).not.toMatch(/ 200 /);
  });
});

describe('odd JSON', () => {
  const tasks = () => `/bases/${s.base}/tables/${s.tasks}/records`;
  const post = async (path: string, text: string) => {
    const client = s.running.url;
    return fetch(`${client}/api/v1${path}`, { method: 'POST', body: text, headers: { origin: client, 'content-type': 'application/json' } });
  };
  it.each(['{"__proto__":{"records":[]}}', '{"constructor":{"prototype":{"polluted":1}}}', '[', '1e999', '"x"', 'null', '['.repeat(100_000), `{"secret":${'{"a":'.repeat(50_000)}1${'}'.repeat(50_000)}}`, '{"secret":1e400}'])('does no harm %#', async (text) => {
    for (const path of ['/session', '/forms/open', tasks()]) expect((await post(path, text)).status).toBeLessThan(500);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(({} as Record<string, unknown>)['records']).toBeUndefined();
  });
  it('odd keys and values in cells of a record are refused, never a failure', async () => {
    for (const fields of [{ constructor: 1 }, { toString: 'x' }, { [s.name]: { a: 1 } }, { [s.hours]: '1e999' }, { [s.hours]: Number.MAX_VALUE }, { [s.name]: '\u0000\ud800' }, JSON.parse('{"__proto__":"x"}')]) {
      const { status: code } = await s.send('ada', 'POST', `${s.records(s.tasks)}`, { records: [{ fields }] });
      expect([JSON.stringify(fields), code < 500]).toEqual([JSON.stringify(fields), true]);
    }
  });
});

describe('two at once', () => {
  it('a right taken away beside many writes: none is written after the answer that it is gone', async () => {
    await s.person('eve', null); await s.role('eve', 'base', s.base, 'editor');
    const writes = Array.from({ length: 20 }, (_, at) => s.send('eve', 'POST', s.records(s.tasks), { records: [{ fields: { [s.name]: `eve ${at}` } }] }));
    await s.role('eve', 'base', s.base, 'none');
    const late = await s.send('eve', 'POST', s.records(s.tasks), { records: [{ fields: { [s.name]: 'eve late' } }] });
    expect(late.status).toBe(404);
    const done = await Promise.all(writes);
    // 401: a changed role ends the sessions of that person.
    expect(done.map(({ status: code }) => code).filter((code) => ![200, 401, 403, 404].includes(code))).toEqual([]);
    const { n } = s.db.prepare("SELECT count(*) AS n FROM records WHERE table_id = ?").get(s.tasks) as { n: number };
    expect(Number(n)).toBe(done.filter(({ status: code }) => code === 200).length);
  });
});
