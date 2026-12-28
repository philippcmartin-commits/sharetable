import { cpSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import type { MoveState } from '@sharetable/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dataFolder, startIn } from '../../app/client.ts';
import { sendJson } from '../web/client.ts';
import { bytes, id, inventedBase, LOST, T } from './base.ts';
import { TOKEN } from './fake.ts';
import type { Asked } from './fake.ts';
import { allFiles, BASE, importing } from './office.ts';
import type { ImportOffice } from './office.ts';

const COUNT = 330;
let o: ImportOffice;
let before: ReturnType<ImportOffice['left']>;
beforeAll(async () => { o = await importing(inventedBase(COUNT), { pageSize: 50 }); });
beforeEach(() => { o.airtable.state.fault = null; o.airtable.asked.length = 0; o.airtable.clock.waits.length = 0; before = o.left(); });

const tasks = `/v0/${BASE}/${T.tasks}`;
const [long, short] = [`/files/${id('att', 'long')}`, `/files/${id('att', 'short')}`];
const run = async (extra: object = {}): Promise<MoveState> => o.over(await o.start(extra));
/** The next `times` requests to this path get another answer. */
function trouble(path: string, times: number, answer: (response: ServerResponse, one: Asked) => void, from = 1): void {
  let count = 0;
  o.airtable.state.fault = (one, response) => {
    if (one.path.split('?')[0] !== path && one.tool !== path) return false;
    count += 1;
    if (count < from || count >= from + times) return false;
    answer(response, one);
    return true;
  };
}
const cut = (type: string, begin: string | Buffer, length: number) => (response: ServerResponse): void => { response.writeHead(200, { 'content-type': type, 'content-length': length }); response.write(begin, () => { setTimeout(() => { response.destroy(); }, 5); }); };
/** The whole base, each record once. */
async function isWhole(move: MoveState): Promise<void> {
  expect(move).toMatchObject({ status: 'ready', problem: null });
  const report = await o.report(move.baseId!);
  expect(Object.fromEntries(report.counts.flatMap(({ what, there, here }) => (there === here ? [] : [[what, there - here]])))).toEqual(LOST);
  expect(report.counts.find(({ what }) => what === 'records')?.here).toBe(COUNT + 33);
  expect(report.counts.find(({ what }) => what === 'files')?.here).toBe(4);
  expect(o.airtable.wrong).toEqual([]);
  expect(allFiles(join(o.folder, 'moving'))).toEqual([]);
}
const nothingLeft = (): void => { expect(o.left()).toEqual(before); };

describe('trouble that passes', () => {
  it('429: everybody waits half a minute, or as long as it says', async () => {
    trouble(tasks, 1, (response) => { sendJson(response, {}, 429); }, 3);
    await isWhole(await run());
    expect(o.airtable.clock.waits.filter((ms) => ms === 30_000).length).toBeGreaterThan(0);
  });
  it('500, and an answer that breaks off', async () => {
    let count = 0;
    trouble(tasks, 3, (response) => { count += 1; if (count === 2) cut('application/json', '{"records":[', 5000)(response); else sendJson(response, {}, 500); }, 2);
    await isWhole(await run());
    expect(count).toBe(3);
  });
  it('a file that breaks off is fetched again', async () => {
    trouble(long, 2, cut('text/plain', bytes.long.subarray(0, 100_000), bytes.long.length));
    await isWhole(await run());
    expect(o.airtable.asked.filter(({ path }) => path === long)).toHaveLength(3);
  });
  it('an address of a file that is too old: the record is asked for a new one', async () => {
    trouble(short, 1, (response) => { response.writeHead(410).end(); });
    await isWhole(await run());
    expect(o.airtable.asked.filter(({ path }) => path.startsWith(`/v0/${BASE}/${T.projects}/rec`) && !path.endsWith('/comments'))).toHaveLength(1);
  });
  it('a list that has expired is read from its beginning, and nothing is there twice', async () => {
    trouble(tasks, 1, (response) => { o.airtable.lists.clear(); sendJson(response, { error: { type: 'LIST_RECORDS_ITERATOR_NOT_AVAILABLE' } }, 422); }, 4);
    const move = await run();
    await isWhole(move);
    expect(o.airtable.asked.filter(({ path, query }) => path === tasks && !query.has('offset'))).toHaveLength(2);
  });
  it('a page that is too large is asked for in smaller ones', async () => {
    const small = await importing(inventedBase(COUNT));
    small.airtable.addresses.web.limits = { answerBytes: 30_000 };
    small.airtable.state.fault = null;
    const move = await small.over(await small.start());
    expect(move.status).toBe('ready');
    expect((await small.report(move.baseId!)).counts.find(({ what }) => what === 'records')).toEqual({ what: 'records', there: COUNT + 33, here: COUNT + 33 });
    expect(new Set(small.airtable.asked.flatMap(({ query }) => query.get('pageSize') ?? [])).size).toBeGreaterThan(1);
  });
});

describe('trouble that stays', () => {
  const ends = async (problem: string): Promise<void> => { expect(await run()).toMatchObject({ status: 'failed', problem, baseId: null }); nothingLeft(); };
  it.each([401, 403])('a token that loses its right midway (%i)', async (status) => { trouble(tasks, 1000, (response) => { sendJson(response, { error: { type: 'X' } }, status); }, 3); await ends('refused'); });
  it('a table that is deleted meanwhile', async () => { trouble(tasks, 1000, (response) => { sendJson(response, { error: 'NOT_FOUND' }, 404); }, 2); await ends('gone'); });
  it('a server that is gone', async () => { trouble(tasks, 1e9, (response) => { response.destroy(); }, 2); await ends('unreachable'); });
  it('a list that always expires', async () => { trouble(tasks, 1000, (response) => { sendJson(response, { error: { type: 'LIST_RECORDS_ITERATOR_NOT_AVAILABLE' } }, 422); }, 2); await ends('unreachable'); });
  it.each([
    ['no JSON', '<html>Sign in</html>'], ['another JSON', '{"records":7}'], ['nested too deep', `{"records":[${'['.repeat(5000)}${']'.repeat(5000)}]}`], ['nothing', ''], ['the same offset for ever', '{"records":[],"offset":"again"}'],
  ])('an answer that makes no sense: %s', async (_name, text) => { trouble(tasks, 1e9, (response) => { response.writeHead(200, { 'content-type': 'application/json' }).end(text); }); await ends('broken'); });
  it('an answer without an end', async () => {
    const limits = o.airtable.addresses.web.limits;
    o.airtable.addresses.web.limits = { answerBytes: 200_000 };
    trouble(`/v0/meta/bases/${BASE}/tables`, 1e9, (response) => { response.writeHead(200, { 'content-type': 'application/json' }).end(`{"tables":["${'x'.repeat(1_000_000)}"]}`); });
    await ends('broken');
    if (limits) o.airtable.addresses.web.limits = limits; else delete o.airtable.addresses.web.limits;
  });
  it('a base that the token can’t see', async () => { expect(await run({ baseId: id('app', 'Elsewhere') })).toMatchObject({ status: 'failed', problem: 'gone' }); nothingLeft(); });
});

describe('automations that can’t be had', () => {
  it('a token that Airtable refuses there: the base comes without them, and the report says so', async () => {
    trouble('list_automations', 10, (response) => { sendJson(response, {}, 401); });
    const move = await run();
    expect(move.status).toBe('ready');
    expect((await o.report(move.baseId!)).left).toContainEqual(expect.objectContaining({ what: 'automation', how: 'missing', where: 'Automations' }));
  });
  it('a server that doesn’t answer ends the work', async () => {
    trouble('get_automation', 1e9, (response) => { response.destroy(); });
    expect(await run()).toMatchObject({ status: 'failed', problem: 'unreachable' });
  });
});

describe('stopping', () => {
  it.each([['the list of bases', '/v0/meta/bases'], ['the tables', `/v0/meta/bases/${BASE}/tables`], ['automations', 'get_automation'], ['records', tasks], ['a file', long], ['comments', `/v0/${BASE}/${T.projects}/${inventedBase(1).records[T.projects]![0]!.id}/comments`]])(
    'while it waits for %s', async (_name, path) => {
      const asked = Promise.withResolvers<void>();
      // It never answers, so only a stop can end this.
      trouble(path, 1e9, () => { asked.resolve(); });
      const move = await o.start();
      await asked.promise;
      await o.must('POST', `/moves/${move.id}/stop`);
      expect(await o.over(move)).toMatchObject({ status: 'stopped', baseId: null });
      nothingLeft();
      o.airtable.state.fault = null;
      await isWhole(await run());
    });
  it('the server that stops doesn’t wait for Airtable', async () => {
    const own = await importing(inventedBase(COUNT));
    const asked = Promise.withResolvers<void>();
    own.airtable.state.fault = ({ path }) => { if (path !== tasks) return false; asked.resolve(); return true; };
    await own.start();
    await asked.promise;
    await own.running.stop();
    expect(allFiles(join(own.folder, 'moving'))).toEqual([]);
  });
});

it('a crash in the middle: the next start removes what is left, and the token was in none of it', async () => {
  const crashed = dataFolder();
  trouble(tasks, 1, (response) => { cpSync(o.folder, crashed, { recursive: true, filter: (path) => basename(path) !== 'lock' && !path.endsWith('.db-shm') }); sendJson(response, {}, 500); }, 4);
  await isWhole(await run());
  expect(allFiles(join(crashed, 'moving')).length).toBeGreaterThan(2);
  for (const path of allFiles(crashed)) expect(readFileSync(path).includes(TOKEN.slice(4, 30)), path).toBe(false);
  const again = await startIn(crashed);
  expect(allFiles(join(crashed, 'moving'))).toEqual([]);
  expect(again.parts.store.db.prepare("SELECT count(*) AS n FROM moves WHERE status IN ('waiting', 'running')").get()).toEqual({ n: 0 });
  await again.stop();
});

it('one at a time for each person', async () => {
  const wait = Promise.withResolvers<ServerResponse>();
  trouble('/v0/meta/bases', 1, (response) => { wait.resolve(response); });
  const first = await o.start();
  expect(await o.ada.send('POST', `${o.inside}/import`, { ...o.body, comments: false })).toMatchObject({ status: 409, code: 'alreadyRunning' });
  const response = await wait.promise;
  sendJson(response, {}, 500);
  await isWhole(await o.over(first));
  await isWhole(await run());
});

describe('addresses of files that lead elsewhere', () => {
  it('are never asked, and the file stands in the report', async () => {
    let hits = 0;
    const trap = createServer((_request, response) => { hits += 1; response.end('secret'); });
    await new Promise<void>((resolve) => { trap.listen(0, '127.0.0.1', resolve); });
    const { port } = trap.address() as AddressInfo;
    const base = inventedBase(3);
    const addresses = [`http://127.0.0.1:${port}/a`, `https://127.0.0.1:${port}/a`, 'http://192.168.1.1/admin', 'https://192.168.1.1/admin', 'file:///C:/Windows/win.ini', 'http://localhost/x', '//evil.example/x', 'https://evil.example/x', 'not an address', 'https://airtableusercontent.com.evil.example/x'];
    const files = Object.keys(base.records[T.projects]![0]!.fields).find((key) => key.startsWith('fldPfiles'))!;
    base.records[T.projects]![0]!.fields[files] = addresses.map((url, index) => ({ id: id('att', `Trap${index}`), filename: `trap ${index}`, size: 6, type: 'text/plain', url }));
    base.records[T.projects]![1]!.fields[files] = [{ id: id('att', 'Turn'), filename: 'turn', size: 6, type: 'text/plain' }];
    const own = await importing(base);
    own.airtable.state.fault = ({ path }, response) => { if (path !== `/files/${id('att', 'Turn')}`) return false; response.writeHead(302, { location: `http://127.0.0.1:${port}/turned` }).end(); return true; };
    const move = await own.over(await own.start());
    expect(move.status).toBe('ready');
    const lost = (await own.report(move.baseId!)).left.filter(({ what }) => what === 'file');
    expect(lost.reduce((sum, { count }) => sum + count, 0)).toBe(addresses.length + 1);
    expect(hits).toBe(0);
    await new Promise((resolve) => { trap.close(resolve); });
  });
});

it('a link that Airtable shows as one record, but that has two: it takes several here, and nothing is lost', async () => {
  const base = inventedBase(3);
  const parent = Object.keys(base.records[T.projects]![2]!.fields).find((key) => key.startsWith('fldPparent'))!;
  base.records[T.projects]![2]!.fields[parent] = [base.records[T.projects]![0]!.id, base.records[T.projects]![1]!.id];
  const own = await importing(base);
  const move = await own.over(await own.start());
  const [projects] = (await own.must('GET', `/bases/${move.baseId}`)).tables;
  expect(projects.fields.find(({ name }: { name: string }) => name === 'Parent').options.single).toBe(false);
  expect((await own.records(move.baseId!, projects.id))[2].fields.Parent.map(({ name }: { name: string }) => name)).toEqual(['Project 0', 'Project 1']);
});

describe('rights', () => {
  it('only somebody who may make a base in this workspace may use any of it', async () => {
    const own = await importing(inventedBase(3));
    const { browser: eve } = await own.person('eve', 'editor');
    const ask = async (who: typeof eve): Promise<(string | undefined)[]> => {
      const replies = [];
      for (const [path, body] of [['bases', { token: TOKEN }], ['look', own.body], ['import', { ...own.body, comments: false }]] as const) replies.push((await who.send('POST', `${own.inside}/${path}`, body)).code);
      return replies;
    };
    expect(await ask(eve)).toEqual(['notAllowed', 'notAllowed', 'notAllowed']);
    expect(await ask((await own.person('mallory', null)).browser)).toEqual(['notFound', 'notFound', 'notFound']);
    expect(own.airtable.asked).toEqual([]);
  });
  it('that go while the work runs: there is no new base', async () => {
    const own = await importing(inventedBase(COUNT));
    const bob = await own.person('bob', 'owner');
    own.airtable.state.fault = ({ path }) => { if (path === tasks) own.running.parts.store.db.prepare('DELETE FROM role_grants WHERE principal_id = ?').run(bob.id); return false; };
    const start = await bob.browser.send('POST', `${own.inside}/import`, { ...own.body, comments: false });
    expect(start.status).toBe(200);
    await own.running.parts.moving.settled();
    expect(own.running.parts.store.db.prepare('SELECT status, problem FROM moves').all()).toEqual([{ status: 'failed', problem: 'changed' }]);
    expect(own.left()).toMatchObject({ bases: 1, records: 0, people: 0 });
  });
  it('people: only somebody whom the person may know becomes the account here', async () => {
    const own = await importing(inventedBase(3));
    await own.person('cleo', null);
    const report = async (who: { send: ImportOffice['ada']['send'] }): Promise<string[]> => {
      const { body } = await who.send('POST', `${own.inside}/import`, { ...own.body, comments: false });
      const move = await (async () => { await own.running.parts.moving.settled(); return (await who.send('GET', `/moves/${body.id}`)).body; })();
      expect(move.status).toBe('ready');
      return own.running.parts.store.db.prepare('SELECT u.name FROM users u WHERE u.came_with = ? ORDER BY u.name').all(move.baseId).map(({ name }) => String(name));
    };
    // Ada manages access, so she knows everybody. Dora may make bases and shares none with Cleo.
    expect(await report(own.ada)).toEqual([]);
    const dora = await own.person('dora', 'creator');
    expect(await report(dora.browser)).toEqual(['Cleo Example']);
  });
});
