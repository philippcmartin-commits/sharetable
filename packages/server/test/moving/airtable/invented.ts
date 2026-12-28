import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Addresses } from '../../../src/moving/airtable/api.ts';
import { quickClock, sendJson } from '../web/client.ts';

export interface FakeTable { id: string; name: string; primaryFieldId: string; fields: object[]; views: object[]; description?: string }
export interface FakeRecord { id: string; createdTime: string; fields: Record<string, unknown>; comments?: object[] }
export interface FakeBase { id: string; name: string; tables: FakeTable[]; records: Record<string, FakeRecord[]>; automations: object[]; files: Record<string, Buffer> }
export interface Asked { method: string; path: string; query: URLSearchParams; /** Of a tool. */ tool?: string; args?: Record<string, unknown> }
type Fault = (asked: Asked, response: ServerResponse) => boolean | void;

/** Every one is invented. */
export const TOKEN = 'patInventedForTests.0123456789abcdef0123456789abcdef';
async function listening(servers: Server[], handle: (request: IncomingMessage, response: ServerResponse) => void): Promise<number> {
  const server = createServer(handle);
  servers.push(server);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return (server.address() as AddressInfo).port;
}

/**
 * A small Airtable on this computer. It says what was asked, and `wrong` has everything that nobody may ever ask of the real one: another method than
 * GET, another tool than the two that read, the token on a server for files, a request without it elsewhere.
 */
export async function inventedAirtable(base: FakeBase, { pageSize = 100, asEvents = false }: { pageSize?: number; asEvents?: boolean } = {}) {
  const [asked, wrong]: [Asked[], string[]] = [[], []];
  const state: { fault: Fault | null; scopes: string[] } = { fault: null, scopes: ['schema.bases:read', 'data.records:read', 'data.recordComments:read'] };
  const lists = new Map<string, { records: FakeRecord[]; at: number }>();
  const session = randomUUID();
  const servers: Server[] = [];

  const filePort = await listening(servers, (request, response) => {
    const one: Asked = { method: request.method ?? '', path: request.url ?? '', query: new URLSearchParams() };
    asked.push(one);
    if (request.headers.authorization !== undefined) wrong.push(`the token went to the server for files: ${one.path}`);
    if (one.method !== 'GET') wrong.push(`${one.method} ${one.path}`);
    if (state.fault?.(one, response)) return;
    const file = base.files[one.path.replace('/files/', '').split('?')[0] ?? ''];
    if (file) response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': file.length }).end(file); else response.writeHead(410).end();
  });
  const fileAddress = (id: string): string => `http://127.0.0.1:${filePort}/files/${id}`;
  const withFiles = (record: FakeRecord): object => ({
    id: record.id, createdTime: record.createdTime,
    fields: Object.fromEntries(Object.entries(record.fields).map(([id, value]) => [id, Array.isArray(value) ? value.map((one: unknown) => (typeof one === 'object' && one !== null && 'type' in one && !('url' in one) && 'filename' in one ? { ...one, url: fileAddress((one as unknown as { id: string }).id) } : one)) : value])),
  });

  const port = await listening(servers, (request, response) => { void (async () => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const one: Asked = { method: request.method ?? '', path: url.pathname, query: url.searchParams };
    asked.push(one);
    if (request.headers.authorization !== `Bearer ${TOKEN}`) { if (url.pathname !== '/mcp' || request.headers.authorization === undefined) wrong.push(`no token: ${one.path}`); sendJson(response, { error: { type: 'AUTHENTICATION_REQUIRED' } }, 401); return; }
    if (url.pathname === '/mcp') { await mcp(request, response, one); return; }
    if (one.method !== 'GET') wrong.push(`${one.method} ${one.path}`);
    if (state.fault?.(one, response)) return;
    api(one, response);
  })(); });

  function api({ path, query }: Asked, response: ServerResponse): void {
    const [, , first, second, third, fourth] = path.split('/').map(decodeURIComponent);
    if (first === 'meta' && second === 'whoami') return sendJson(response, { id: 'usrInvented00001', scopes: state.scopes });
    if (first === 'meta' && second === 'bases' && third === undefined) return sendJson(response, { bases: [{ id: base.id, name: base.name, permissionLevel: 'create' }] });
    if (first === 'meta' && second === 'bases') return third === base.id ? sendJson(response, { tables: base.tables }) : sendJson(response, { error: { type: 'NOT_FOUND' } }, 404);
    const records = first === base.id ? base.records[second ?? ''] : undefined;
    if (!records) return sendJson(response, { error: { type: 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND' } }, 403);
    if (third !== undefined) {
      const record = records.find(({ id }) => id === third);
      if (!record) return sendJson(response, { error: 'NOT_FOUND' }, 404);
      return sendJson(response, fourth === 'comments' ? { comments: record.comments ?? [], offset: null } : withFiles(record));
    }
    if (query.get('returnFieldsByFieldId') !== 'true') wrong.push('records by the names of their fields');
    const offset = query.get('offset');
    const size = Math.min(pageSize, Number(query.get('pageSize')));
    const list = offset === null ? { records, at: 0 } : lists.get(offset);
    if (!list) return sendJson(response, { error: { type: 'LIST_RECORDS_ITERATOR_NOT_AVAILABLE' } }, 422);
    const next = randomUUID();
    const isMore = list.at + size < records.length;
    if (isMore) lists.set(next, { records, at: list.at + size });
    sendJson(response, { records: records.slice(list.at, list.at + size).map((record) => ({ ...withFiles(record), commentCount: record.comments?.length ?? 0 })), ...(isMore ? { offset: next } : {}) });
  }

  async function mcp(request: IncomingMessage, response: ServerResponse, one: Asked): Promise<void> {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const message = JSON.parse(Buffer.concat(parts).toString()) as { id?: number; method: string; params?: { name?: string; arguments?: Record<string, unknown> } };
    const answer = (result: unknown): void => {
      const text = JSON.stringify({ jsonrpc: '2.0', id: message.id, result });
      if (asEvents) response.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': session }).end(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\n\nevent: message\ndata: ${text}\n\n`);
      else response.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': session }).end(text);
    };
    if (message.method === 'initialize') return answer({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Invented', version: '1' } });
    if (request.headers['mcp-session-id'] !== session) wrong.push('no session');
    if (message.method === 'notifications/initialized') { response.writeHead(202).end(); return; }
    Object.assign(one, { tool: message.params?.name, args: message.params?.arguments });
    if (message.method !== 'tools/call' || !['list_automations', 'get_automation'].includes(one.tool ?? '')) wrong.push(`MCP: ${message.method} ${one.tool}`);
    if (state.fault?.(one, response)) return;
    const content = (value: unknown): void => { answer({ content: [{ type: 'text', text: JSON.stringify(value) }] }); };
    if (one.tool === 'list_automations') return content({ sections: [{ name: 'Daily', automations: base.automations.map((whole) => ({ ...whole, nodes: undefined, trigger: undefined })) }] });
    return content({ automation: base.automations.find((whole) => (whole as { id: string }).id === one.args?.['automationId']) });
  }

  const [host, files] = [`127.0.0.1:${port}`, `127.0.0.1:${filePort}`];
  const clock = quickClock();
  const addresses: Addresses = {
    api: `http://${host}/v0`, mcp: `http://${host}/mcp`, loginHosts: [host],
    web: { hosts: [host, files], allowed: [port, filePort].map((one) => ({ host: '127.0.0.1', port: one })), clock, resolve: () => Promise.reject(new Error('No name is looked up in a test')) },
  };
  return {
    addresses, asked, wrong, state, clock, lists, fileAddress, ports: { api: port, files: filePort },
    async stop(): Promise<void> { for (const server of servers) { server.closeAllConnections(); await new Promise((resolve) => { server.close(resolve); }); } },
  };
}
export type FakeAirtable = Awaited<ReturnType<typeof inventedAirtable>>;
