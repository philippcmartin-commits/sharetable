import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { aiProgram, studioWithAi } from './client.ts';

let studio: Awaited<ReturnType<typeof studioWithAi>>;
beforeAll(async () => { studio = await studioWithAi(); });
afterAll(async () => { await studio.running.stop(); });

const PING = { jsonrpc: '2.0', id: 1, method: 'ping' };
/** Without `fetch`, which sets the host itself. Headers that differ with every answer are left out. */
const raw = async (path: string, { method = 'POST', body = JSON.stringify(PING), headers = {} }: { method?: string; body?: string; headers?: Record<string, string> } = {}) =>
  new Promise<{ status: number; headers: object; text: string }>((resolve, reject) => {
    const sent = request(`${studio.running.url}${path}`, { method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers } }, (answer) => {
      let text = '';
      answer.on('data', (part: Buffer) => { text += part.toString(); });
      answer.on('end', () => { const { date: _, ...rest } = answer.headers; resolve({ status: answer.statusCode ?? 0, headers: rest, text }); });
    });
    sent.on('error', reject);
    sent.end(body);
  });
const bearer = (secret: string) => ({ authorization: `Bearer ${secret}` });

describe('switched off', () => {
  it('answers like an address that does not exist, whatever is sent', async () => {
    const { secret } = await studio.token();
    await studio.must('PATCH', '/ai/settings', { isOn: false });
    const tries = [{}, { headers: bearer(secret) }, { headers: { origin: 'https://evil.example' } }, { body: '{"broken' }, { method: 'GET', body: '' }, { method: 'DELETE', body: '' }, { method: 'PUT' }, { headers: { authorization: 'Bearer wrong' } }];
    for (const one of tries) expect(await raw('/mcp', one), JSON.stringify(one)).toEqual(await raw('/nothing', one));
    await studio.must('PATCH', '/ai/settings', { isOn: true });
    expect((await raw('/mcp', { headers: bearer(secret) })).status).toBe(200);
  });
});

describe('who may come in', () => {
  it('takes a token in the header and nothing else', async () => {
    const { secret } = await studio.token();
    const cookie = studio.ada.cookie();
    for (const headers of [{}, { cookie }, { cookie, origin: studio.running.url }, bearer('st_wrong_wrong_wrong_wrong_wrong'), { authorization: `Basic ${secret}` }, { 'x-api-key': secret }]) {
      const reply = await raw('/mcp', { headers });
      expect(reply, JSON.stringify(headers)).toMatchObject({ status: 401, headers: { 'www-authenticate': 'Bearer' } });
      expect(reply.text).not.toContain('jsonrpc');
    }
    expect((await raw(`/mcp?token=${secret}`)).status).toBe(401);
    // A cookie next to a good token changes nothing.
    expect(await raw('/mcp', { headers: { ...bearer(secret), cookie } })).toMatchObject({ status: 200, text: '{"jsonrpc":"2.0","id":1,"result":{}}' });
  });
  it('refuses other websites and other host names, also with a good token', async () => {
    const { secret } = await studio.token();
    for (const origin of ['https://evil.example', 'null', `${studio.running.url}.evil.example`, 'http://127.0.0.1:1']) expect((await raw('/mcp', { headers: { ...bearer(secret), origin } })).status, origin).toBe(403);
    expect((await raw('/mcp', { headers: { ...bearer(secret), origin: studio.running.url } })).status).toBe(200);
    expect((await raw('/mcp', { headers: { ...bearer(secret), host: 'evil.example' } })).status).not.toBe(200);
  });
  it('ends with the token', async () => {
    const { secret, id } = await studio.token();
    expect((await raw('/mcp', { headers: bearer(secret) })).status).toBe(200);
    await studio.must('DELETE', `/me/tokens/${id}`);
    expect((await raw('/mcp', { headers: bearer(secret) })).status).toBe(401);
  });
  it('has no streams and no sessions', async () => {
    const { secret } = await studio.token();
    for (const method of ['GET', 'DELETE']) expect(await raw('/mcp', { method, body: '', headers: bearer(secret) })).toMatchObject({ status: 405, headers: { allow: 'POST' } });
    expect((await raw('/mcp', { headers: bearer(secret) })).headers).not.toHaveProperty('mcp-session-id');
  });
});

describe('JSON-RPC', () => {
  const error = (code: number, id: unknown = null) => ({ jsonrpc: '2.0', id, error: { code } });
  it.each([
    ['{"jsonrpc":"2.0",', -32700], ['', -32700], ['{"jsonrpc":"2.0","id":1,"method":"ping","params":{"__proto__":{"canWrite":true}}}', -32700], ['{"jsonrpc":"2.0","id":1,"method":"ping","params":{"constructor":{"prototype":{"a":1}}}}', -32700],
    ['"ping"', -32600], ['null', -32600], ['7', -32600], ['[]', -32600], ['{}', -32600], [{ ...PING, jsonrpc: '1.0' }, -32600], [{ jsonrpc: '2.0', id: 1 }, -32600, 1], [{ ...PING, method: 7 }, -32600, 1],
    [{ ...PING, id: null }, -32600], [{ ...PING, id: 1.5 }, -32600], [{ ...PING, id: {} }, -32600], [{ ...PING, id: [1] }, -32600], [{ ...PING, id: true }, -32600], [{ ...PING, id: 'x'.repeat(201) }, -32600],
    ['{"jsonrpc":"2.0","id":12345678901234567890,"method":"ping"}', -32600], ['{"jsonrpc":"2.0","id":1e999,"method":"ping"}', -32600], [{ ...PING, params: [1] }, -32602, 1], [{ ...PING, params: 'x' }, -32602, 1],
    [`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":${'{"a":'.repeat(150_000)}1${'}'.repeat(150_000)}}`, -32600], [`${'['.repeat(500_000)}${']'.repeat(500_000)}`, -32600],
  ] as [unknown, number, unknown?][])('refuses %.80s', async (body, code, id = null) => {
    const reply = await studio.ai.post(body, { 'mcp-protocol-version': '2025-03-26' });
    expect(reply).toMatchObject({ status: 400, body: error(code, id) });
    expect(reply.text.length).toBeLessThan(300);
  });
  it('answers unknown methods and tools as the protocol says', async () => {
    for (const method of ['resources/list', 'prompts/list', 'constructor', '__proto__', 'tools', '']) expect((await studio.ai.post({ ...PING, method })), method).toMatchObject({ status: 200, body: error(-32601, 1) });
    for (const params of [undefined, {}, { name: 'drop_table' }, { name: 7 }, { name: 'constructor' }, { name: 'list_bases', arguments: [1] }, { name: 'list_bases', arguments: 'x' }]) {
      expect((await studio.ai.post({ ...PING, method: 'tools/call', params })).body, JSON.stringify(params)).toMatchObject(error(-32602, 1));
    }
  });
  it('takes notifications and answers to nothing without a word', async () => {
    for (const body of [{ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }, { jsonrpc: '2.0', method: 'anything' }, { jsonrpc: '2.0', id: 3, result: {} }]) expect(await studio.ai.post(body)).toMatchObject({ status: 202, text: '' });
    // A notification can't do anything either, because nobody would hear of it.
    expect((await studio.ai.post({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'create_interface', arguments: { base_id: studio.baseId, name: 'Silent' } } })).status).toBe(202);
    expect((await studio.ai.call('list_pages', { base_id: studio.baseId })).data).toEqual([]);
  });
  it('takes several messages in one body where the version has that, in order', async () => {
    const lists = { 'mcp-protocol-version': '2025-03-26' };
    const make = (id: unknown) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'create_interface', arguments: { base_id: studio.baseId, name: `Portal ${String(id)}` } } });
    const reply = await studio.ai.post([make('a'), { jsonrpc: '2.0', method: 'notifications/x' }, make('b'), { nonsense: true }, { ...PING, id: 5 }], lists);
    expect(reply.body.map(({ id }: { id: unknown }) => id)).toEqual(['a', 'b', null, 5]);
    expect((await studio.ai.call('list_pages', { base_id: studio.baseId })).data.map(({ name }: { name: string }) => name)).toEqual(['Portal a', 'Portal b']);
    expect((await studio.ai.post([{ jsonrpc: '2.0', method: 'x' }], lists))).toMatchObject({ status: 202, text: '' });
    expect((await studio.ai.post([make(1), make(1)], lists)).body, 'the same id twice').toMatchObject(error(-32600));
    expect((await studio.ai.post(Array.from({ length: 21 }, (_, id) => ({ ...PING, id })), lists)).body, 'too many').toMatchObject(error(-32600));
    expect((await studio.ai.post([PING])).body, 'newer versions have no lists').toMatchObject(error(-32600));
    expect((await studio.ai.call('list_pages', { base_id: studio.baseId })).data).toHaveLength(2);
  });
  it('knows the versions it says it knows', async () => {
    for (const version of ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']) {
      expect((await studio.ai.ask('initialize', { protocolVersion: version })).body.result.protocolVersion).toBe(version);
      expect((await studio.ai.post(PING, { 'mcp-protocol-version': version })).status).toBe(200);
    }
    expect((await studio.ai.ask('initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion).toBe('2025-11-25');
    expect((await studio.ai.post(PING, { 'mcp-protocol-version': '1999-01-01' })).status).toBe(400);
  });
  it('takes at most 1 MB, and only JSON', async () => {
    // Only announced: whoever really sends it may find the connection closed before the answer.
    const { secret } = await studio.token();
    expect((await raw('/mcp', { body: '{', headers: { ...bearer(secret), 'content-length': String(1024 * 1024 + 1) } })).status).toBe(413);
    expect((await studio.ai.post('jsonrpc=2.0', { 'content-type': 'application/x-www-form-urlencoded' })).status).toBe(415);
  });
});

describe('arguments of tools', () => {
  it('says what is wrong with them, and never leaves the way of the tool', async () => {
    const wrong: [object, string][] = [
      [{}, 'missing'], [{ base_id: 7 }, 'Expected a text'], [{ base_id: '' }, 'Expected an ID like app…'], [{ base_id: '../../users' }, 'Expected an ID like app…'], [{ base_id: `${studio.baseId}/access` }, 'Expected an ID like app…'],
      [{ base_id: `${studio.baseId}?x=1` }, 'Expected an ID'], [{ base_id: studio.baseId, admin: true }, 'There is no such argument'], [{ base_id: studio.baseId, table_ids: 'tblA' }, 'Expected a list'],
    ];
    for (const [args, said] of wrong) expect(await studio.ai.call('describe_base', args), JSON.stringify(args)).toMatchObject({ isError: true, text: expect.stringContaining(said) as string });
    expect((await studio.ai.call('describe_base', { base_id: 'appAAAAAAAAAAAAAA' })).text).toContain('(notFound)');
  });
});

it('lets one person have ten bodies open at once, and frees the places when the other side hangs up', async () => {
  const other = await studioWithAi();
  const { hostname, port } = new URL(other.running.url);
  const { secret } = await other.token();
  /** Says how long the body is and never sends all of it. */
  const hanging = Array.from({ length: 10 }, () => {
    const open = request({ hostname, port, path: '/mcp', method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json', 'content-length': 1000 } });
    open.on('error', () => undefined);
    open.write('{');
    return open;
  });
  const states = async (wanted: number): Promise<void> => vi.waitFor(async () => { expect((await other.ai.post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(wanted); }, { timeout: 4000, interval: 50 });
  await states(429);
  expect((await other.ai.post({ jsonrpc: '2.0', id: 1, method: 'ping' })).headers.get('retry-after')).toBe('1');
  hanging[0]?.destroy();
  await states(200);
  for (const one of hanging) one.destroy();
  await other.running.stop();
}, 20_000);

it('takes at most 600 requests a minute from one person', async () => {
  const other = await studioWithAi();
  let refused = 0;
  for (let round = 0; round < 70 && refused === 0; round += 1) refused = (await Promise.all(Array.from({ length: 9 }, () => other.ai.ask('ping')))).filter(({ status }) => status === 429).length;
  expect(refused, 'never too many').toBeGreaterThan(0);
  await other.running.stop();
}, 20_000);

it('counts a token that is not valid like a stranger, and who has a valid one goes on', async () => {
  const other = await studioWithAi();
  const stranger = aiProgram(other.running.url, { authorization: `Bearer ${'x'.repeat(40)}` });
  const statuses: number[] = [];
  for (let at = 0; at < 70; at += 1) statuses.push((await stranger.ask('ping')).status);
  expect([statuses[0], statuses.at(-1)]).toEqual([401, 429]);
  expect((await other.ai.ask('ping')).status).toBe(200);
  await other.running.stop();
});
