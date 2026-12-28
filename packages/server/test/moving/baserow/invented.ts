import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sendJson } from '../web/client.ts';

export interface InventedTable { id: number; name: string; order?: number; fields: Record<string, unknown>[]; rows: Record<string, unknown>[]; views?: Record<string, unknown>[] }
export interface Invented { database: { id: number; name: string }; workspace: { id: number; name: string }; users: { user_id: number; name: string; email: string }[]; tables: InventedTable[]; looks?: Record<number, unknown>; files?: Record<string, string> }
export const TOKEN = 'invented-token-000000000000000000';
export const ACCOUNT = { email: 'ada@example.com', password: 'an invented password' };
export interface Asked { method: string; path: string; query: URLSearchParams; authorization: string | undefined }

/** A server that answers as `assumptions.ts` says Baserow does. It was written from the same public description, so it shows that we follow it, and not that it is right. */
export async function inventedBaserow(data: Invented) {
  const asked: Asked[] = [];
  let sessions = 0;
  const valid = new Set<string>();
  /** Answers instead of the server if it says so. */ let instead: (asked: Asked, response: ServerResponse) => boolean = () => false;
  const server = createServer((request, response) => { void answer(request, response); });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const port = (server.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${port}`;

  function newSession(): object {
    sessions += 1;
    const token = `session-${sessions}`;
    valid.clear();
    valid.add(token);
    return { user: { username: ACCOUNT.email }, token, access_token: token, refresh_token: `refresh-${sessions}` };
  }
  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { pathname, searchParams } = new URL(request.url ?? '/', url);
    const one: Asked = { method: request.method ?? '', path: pathname, query: searchParams, authorization: request.headers.authorization };
    asked.push(one);
    let text = '';
    for await (const chunk of request) text += String(chunk);
    if (instead(one, response)) return;
    const refuse = (status: number, error: string): void => { sendJson(response, { error, detail: `About ${TOKEN}` }, status); };
    if (pathname.startsWith('/media/')) { const file = data.files?.[pathname.slice(7)]; response.writeHead(file === undefined ? 404 : 200).end(file); return; }
    const body = text === '' ? {} : JSON.parse(text) as Record<string, string>;
    if (pathname === '/api/user/token-auth/') { if (body['email'] === ACCOUNT.email && body['password'] === ACCOUNT.password) sendJson(response, newSession()); else refuse(401, 'ERROR_INVALID_CREDENTIALS'); return; }
    if (pathname === '/api/user/token-refresh/') { if (body['refresh_token'] === `refresh-${sessions}`) sendJson(response, newSession()); else refuse(401, 'ERROR_INVALID_REFRESH_TOKEN'); return; }
    const byToken = one.authorization === `Token ${TOKEN}`;
    const bySession = one.authorization?.startsWith('JWT ') === true && valid.has(one.authorization.slice(4));
    if (!byToken && !bySession) { refuse(401, 'ERROR_TOKEN_DOES_NOT_EXIST'); return; }
    const { database, workspace, users, tables } = data;
    const list = tables.map(({ id, name, order }) => ({ id, name, order: order ?? id, database_id: database.id }));
    if (pathname === '/api/database/tables/all-tables/' && byToken) { sendJson(response, list); return; }
    const [, table] = /\/table\/(\d+)\/$/.exec(pathname) ?? [];
    const found = tables.find(({ id }) => id === Number(table));
    if (pathname.startsWith('/api/database/fields/table/') && found) { sendJson(response, found.fields); return; }
    if (pathname.startsWith('/api/database/rows/table/') && found) {
      const [size, page] = [Number(searchParams.get('size')), Number(searchParams.get('page'))];
      if (size > 200) { refuse(400, 'ERROR_PAGE_SIZE_LIMIT'); return; }
      const without = new Set((searchParams.get('exclude') ?? '').split(','));
      const rows = found.rows.slice((page - 1) * size, page * size).map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !without.has(key))));
      if (rows.length === 0 && page > 1) { refuse(404, 'ERROR_INVALID_PAGE'); return; }
      sendJson(response, { count: found.rows.length, next: page * size < found.rows.length ? `${url}${pathname}?page=${page + 1}` : null, previous: null, results: rows });
      return;
    }
    if (!bySession) { refuse(401, 'ERROR_NO_PERMISSION'); return; }
    if (pathname === '/api/workspaces/') { sendJson(response, [{ ...workspace, users }]); return; }
    if (pathname === '/api/applications/') { sendJson(response, [{ id: 900, name: 'A page', type: 'builder', workspace }, { ...database, type: 'database', workspace, tables: list }]); return; }
    if (pathname.startsWith('/api/database/views/table/') && found) { sendJson(response, found.views ?? []); return; }
    const [, view] = /^\/api\/database\/views\/(\d+)\/field-options\/$/.exec(pathname) ?? [];
    if (view) { sendJson(response, { field_options: data.looks?.[Number(view)] ?? {} }); return; }
    refuse(404, 'ERROR_NOT_FOUND');
  }
  return {
    url, port, host: `127.0.0.1:${port}`, asked,
    instead(to: typeof instead): void { instead = to; }, /** Every session ends now, as if time had passed. */ endSessions(): void { valid.clear(); },
    stop: (): Promise<void> => new Promise((resolve) => { server.close(() => { resolve(); }); server.closeAllConnections(); }),
  };
}
export type InventedServer = Awaited<ReturnType<typeof inventedBaserow>>;
