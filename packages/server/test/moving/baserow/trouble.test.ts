import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { browser } from '../../app/client.ts';
import { sendJson } from '../web/client.ts';
import type { Invented } from './invented.ts';
import { TOKEN } from './invented.ts';
import { BY_TOKEN, SIGNED_IN, place } from './moving.ts';
import { f } from './studio.ts';

const it_ = await place();
const { steps, running } = it_;
const ROWS = '/api/database/rows/table/1/';
/** One table with so many rows. */
const list = (count: number): Invented => ({
  workspace: { id: 3, name: 'Studio' }, database: { id: 50, name: 'Long' }, users: [],
  tables: [{ id: 1, name: 'List', fields: [{ id: 1, name: 'Name', order: 1, type: 'text', primary: true }], rows: Array.from({ length: count }, (_, at) => ({ id: at + 1, order: `${at}`, [f(1)]: `Row ${at + 1}` })) }],
});
const bases = async (): Promise<number> => (await steps.must('GET', `/workspaces`)).workspaces.flatMap((one: any) => one.bases).length;
const nothingLeft = async (before: number): Promise<void> => {
  await running.parts.moving.settled();
  expect(await bases()).toBe(before);
  expect(readdirSync(join(it_.data, 'moving'))).toEqual([]);
};
/** In their order. */
const names = (baseId: string): string[] => running.parts.store.db.prepare('SELECT cells FROM records JOIN tables ON tables.id = table_id WHERE base_id = ? ORDER BY records.number').all(baseId)
  .map(({ cells }) => String(Object.values(JSON.parse(String(cells)) as object)[0]));

it('reads page after page, and the order stays', async () => {
  const server = await it_.baserow(list(450));
  const { status, baseId } = await it_.start({ address: server.url, login: BY_TOKEN });
  expect(status).toBe('ready');
  expect(names(baseId!)).toEqual(Array.from({ length: 450 }, (_, at) => `Row ${at + 1}`));
  expect(server.asked.filter(({ path, query }) => path === ROWS && query.get('size') === '200').map(({ query }) => query.get('page'))).toEqual(['1', '2', '3']);
});
it('goes on after 429, an error, a broken answer and a lost connection', async () => {
  const server = await it_.baserow(list(450));
  const troubles = [429, 503, 'half', 'lost'] as const;
  let next = 0;
  server.instead(({ path, query }, response) => {
    if (path !== ROWS || query.get('page') !== '2' || next >= troubles.length) return false;
    const trouble = troubles[next];
    next += 1;
    if (trouble === 'lost') response.destroy();
    else if (trouble === 'half') response.writeHead(200, { 'content-type': 'application/json' }).end('{"count": 450, "resul');
    else sendJson(response, { error: 'x' }, trouble, trouble === 429 ? { 'retry-after': '40' } : {});
    return true;
  });
  const { status, baseId } = await it_.start({ address: server.url, login: BY_TOKEN });
  expect([status, next]).toEqual(['ready', 4]);
  expect(names(baseId!)).toHaveLength(450);
});
it('signs in again when the session ends in the middle', async () => {
  const server = await it_.baserow(list(450));
  let ended = false;
  server.instead(({ path, query }) => { if (path === ROWS && query.get('page') === '2' && !ended) { ended = true; server.endSessions(); } return false; });
  expect(await it_.start({ address: server.url, login: SIGNED_IN })).toMatchObject({ status: 'ready' });
  expect(server.asked.filter(({ path }) => path.startsWith('/api/user/')).map(({ path }) => path)).toEqual(['/api/user/token-auth/', '/api/user/token-refresh/']);
});
it('says so if rows were deleted meanwhile, and takes none twice', async () => {
  const data = list(450);
  const server = await it_.baserow(data);
  server.instead(({ path, query }) => { if (path === ROWS && query.get('page') === '3') data.tables[0]!.rows.splice(0, 100); return false; });
  const { status, baseId } = await it_.start({ address: server.url, login: BY_TOKEN });
  expect(status).toBe('ready');
  const { left } = await steps.report(baseId!);
  expect(left.find(({ where, what }) => where === 'List' && what === 'record')?.why).toMatch(/changed this table while it was read/);
  data.tables[0]!.rows = [...list(200).tables[0]!.rows, ...list(300).tables[0]!.rows.slice(190)];
  server.instead(() => false);
  const again = await it_.start({ address: server.url, login: BY_TOKEN });
  expect(names(again.baseId!)).toHaveLength(300);
  expect((await steps.report(again.baseId!)).left.filter(({ what }) => what === 'record')).toEqual([expect.objectContaining({ where: 'List', how: 'changed' })]);
});

it('a link for one record takes several if a row already has them', async () => {
  const linked = (rows: number[][]): Invented => {
    const [first] = list(3).tables;
    const field = { id: 2, name: 'Next', order: 2, type: 'link_row', primary: false, link_row_table_id: 1, link_row_related_field_id: null, link_row_multiple_relationships: false };
    return { ...list(0), tables: [{ ...first!, fields: [...first!.fields, field], rows: first!.rows.map((row, at) => ({ ...row, [f(2)]: rows[at]!.map((id) => ({ id, value: `Row ${id}` })) })) }] };
  };
  const isSingle = async (rows: number[][]): Promise<unknown> => {
    const server = await it_.baserow(linked(rows));
    const { baseId } = await it_.start({ address: server.url, login: BY_TOKEN });
    const { options } = running.parts.store.db.prepare("SELECT options FROM fields JOIN tables ON tables.id = table_id WHERE base_id = ? AND fields.type = 'link'").get(baseId!) as { options: string };
    const said = (await steps.report(baseId!)).left.some(({ why }) => why.startsWith('It takes several records here'));
    return [(JSON.parse(options) as { single: boolean }).single, said];
  };
  expect(await isSingle([[2], [3], []])).toEqual([true, false]);
  expect(await isSingle([[2, 3], [3], []])).toEqual([false, true]);
});

it.each([
  ['a token that may read nothing', { status: 401, value: { error: 'ERROR_NO_PERMISSION_TO_TABLE', detail: TOKEN } }, 'refused'],
  ['a redirect', { status: 302, value: {}, headers: { location: 'https://example.com/' } }, 'unreachable'],
  ['something else than Baserow', { status: 200, value: { hello: 'you' } }, 'broken'],
  ['a page of rows without their IDs', { status: 200, value: { count: 1, next: null, results: [{ name: 'x' }] } }, 'broken'],
  ['an ID that no server gives', { status: 200, value: { count: 1, next: null, results: [{ id: 1e15 }] } }, 'broken'],
  ['a table that is gone', { status: 404, value: { error: 'ERROR_TABLE_DOES_NOT_EXIST' } }, 'gone'],
  ['errors without an end', { status: 500, value: {} }, 'unreachable'],
] as [string, { status: number; value: unknown; headers?: Record<string, string> }, string][])('ends with %s, and nothing stays', async (_, { status, value, headers }, problem) => {
  const server = await it_.baserow(list(3));
  const before = await bases();
  server.instead(({ path, query }, response) => { if (path !== ROWS || query.get('size') === '1') return false; sendJson(response, value, status, headers); return true; });
  expect(await it_.start({ address: server.url, login: BY_TOKEN })).toMatchObject({ status: 'failed', problem });
  await nothingLeft(before);
});

it('a database that is gone is no matter of rights here', async () => {
  const server = await it_.baserow(list(3));
  expect(await it_.start({ address: server.url, login: SIGNED_IN, databaseId: 77 })).toMatchObject({ status: 'failed', problem: 'gone' });
});

it('stops in the middle, and nothing stays', async () => {
  const server = await it_.baserow(list(450));
  const before = await bases();
  let waiting: (() => void) | null = null;
  const reached = new Promise<void>((resolve) => { waiting = resolve; });
  // Never answered.
  server.instead(({ path, query }) => { if (path !== ROWS || query.get('page') !== '2') return false; waiting?.(); return true; });
  const { id } = await steps.must('POST', `/workspaces/${it_.workspaceId}/baserow/start`, { address: server.url, login: BY_TOKEN, databaseId: 50 });
  await reached;
  await steps.must('POST', `/moves/${id}/stop`);
  expect((await steps.over(id)).status).toBe('stopped');
  await nothingLeft(before);
});

it('refuses with a sentence that helps, and never with what was sent', async () => {
  const server = await it_.baserow(list(3));
  const refused = async (body: object, path: string, why: RegExp): Promise<void> => {
    const reply = await it_.look({ address: server.url, login: BY_TOKEN, ...body });
    expect(reply).toMatchObject({ status: 400, body: { error: { path: [path], message: expect.stringMatching(why) } } });
    expect(JSON.stringify(reply.body)).not.toMatch(/invented|wrong-one/);
  };
  await refused({ login: { kind: 'token', token: 'wrong-one' } }, 'login', /does not take this token/);
  await refused({ login: { ...SIGNED_IN, password: 'wrong-one' } }, 'login', /does not know this email address with this password/);
  await refused({ address: 'ftp://example.com' }, 'address', /not the address of a server/);
  server.instead((_, response) => { sendJson(response, { two_factor_auth: 'totp', token: 'x' }); return true; });
  await refused({ login: SIGNED_IN }, 'login', /second factor/);
  server.instead((_, response) => { sendJson(response, {}, 301, { location: 'https://example.com/' }); return true; });
  await refused({}, 'address', /leads to another one/);
  server.instead((_, response) => { response.writeHead(200).end('<html>'); return true; });
  await refused({}, 'address', /does not answer like Baserow/);
  await server.stop();
  await refused({}, 'address', /does not answer/);
});
it('reaches the own network only where somebody has allowed it, with exactly this port', async () => {
  const server = await it_.baserow(list(3));
  await it_.allow([{ host: '127.0.0.1', port: server.port === 65_535 ? 1 : server.port + 1 }]);
  const { status, body } = await it_.look({ address: server.url, login: BY_TOKEN });
  expect([status, body.error.message]).toEqual([400, expect.stringMatching(/in your own network/)]);
  expect(await it_.start({ address: server.url, login: BY_TOKEN })).toMatchObject({ status: 'failed', problem: 'ownNetwork' });
  expect(server.asked).toEqual([]);
  expect((await it_.allow([{ host: 'http://127.0.0.1', port: 80 }])).code).toBe('invalidValue');
  await it_.allow([{ host: 'Baserow.Example.com', port: 443 }, { host: 'baserow.example.com', port: 443 }]);
  expect(await steps.must('GET', '/settings/import-addresses')).toEqual({ addresses: [{ host: 'baserow.example.com', port: 443 }] });
});
it('lets a person look at one server at a time', async () => {
  const server = await it_.baserow(list(3));
  const answers: (() => void)[] = [];
  const reached = new Promise<void>((resolve) => { server.instead((_, response) => { answers.push(() => { sendJson(response, []); }); resolve(); return true; }); });
  const first = it_.look({ address: server.url, login: BY_TOKEN });
  await reached;
  expect((await it_.look({ address: server.url, login: BY_TOKEN })).code).toBe('alreadyRunning');
  for (const answer of answers) answer();
  expect((await first).status).toBe(200);
  expect((await it_.look({ address: 'ftp://x', login: BY_TOKEN }, browser(running.url))).status).toBe(401);
});
