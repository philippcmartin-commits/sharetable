import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppError, newId, routeList } from '@sharetable/shared';
import type { Permission, RouteName } from '@sharetable/shared';
import { FileAnswer, SessionAnswer, fileHeaders } from '../../src/http/answers.ts';
import type { AuditEntry, LogEntry, Ports, SignedIn } from '../../src/http/ports.ts';
import { REQUESTS_PER_MINUTE } from '../../src/http/limits.ts';
import { buildServer } from '../../src/http/server.ts';
import type { HandlerInput, Handlers } from '../../src/http/server.ts';

const userId = newId('user');
const [baseId, tableId] = [newId('base'), newId('table')];
const [pageId, interfaceId] = [newId('page'), newId('interface')];
const cookie = 'session=cookie-secret';
const token = (name: string) => `Bearer ${name}-token-with-enough-letters`;
const own = { host: 'localhost:4300', origin: 'http://localhost:4300' };
const signedInHeaders = { ...own, cookie, 'x-csrf-token': 'good' };

let app: FastifyInstance;
let allowed: Set<Permission>;
let state: Omit<SignedIn, 'actor'> & { viewing: boolean };
let audits: AuditEntry[];
let logs: LogEntry[];
let managesWorkspace: boolean;
let now: number;
let transact: () => void;
let handle: (name: RouteName, input: HandlerInput) => unknown;

beforeEach(async () => {
  allowed = new Set(['record.read', 'record.create', 'schema.manage', 'users.manage', 'access.manage']);
  state = { confirmed: true, mustSetUpSecondFactor: false, viewing: false };
  audits = []; logs = []; now = 1_000_000; managesWorkspace = false;
  handle = (name) => ({ route: name });
  const ports: Ports = {
    access: { can: (_, permission) => ({ allowed: allowed.has(permission), reasons: [] }), canGrant: () => allowed.has('access.manage') || managesWorkspace,
      table: (_, door, id) => ({ tableId: id, permissions: new Set(door.via === 'page' && door.pageId === pageId ? allowed : []), fields: new Map(), recordFilters: [], doorFilter: null }) },
    session: (secret) => (secret === 'cookie-secret' ? { ...state, actor: { kind: 'user', userId, sessionId: newId('session'), ...(state.viewing ? { viewingAs: { userId, baseId } } : {}) } } : null),
    sessionAgain: (id) => ({ ...state, actor: { kind: 'user', userId, sessionId: id, ...(state.viewing ? { viewingAs: { userId, baseId } } : {}) } }),
    csrfMatches: (_, value) => value === 'good',
    token: (secret) => (secret.startsWith('unknown') ? null : { kind: 'token', userId, tokenId: newId('token'), baseIds: [baseId], canWrite: secret.startsWith('write') }),
    baseOf: (id) => (id === tableId ? baseId : null), baseOfInterface: (id) => (id === interfaceId ? baseId : null), interfaceOf: (id) => (id === pageId ? interfaceId : null),
    // As the database does it: `transact` in a handler stands for a transaction.
    together: (companion, work) => { transact = () => { companion.save(); companion.committed(); }; return work(); },
    audit: (entry) => audits.push(entry), log: (entry) => logs.push(entry), now: () => now,
  };
  const handlers = Object.fromEntries(routeList.map(({ name }) => [name, (input: HandlerInput) => handle(name, input)])) as unknown as Handlers;
  app = await buildServer({ ports, handlers, https: false, allowedHosts: ['localhost:4300'], uploadLimit: () => 1000 });
});
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const send = async (method: Method, url: string, headers: Record<string, string> = signedInHeaders, payload?: object) => {
  const answer = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  return { status: answer.statusCode, body: answer.headers['content-type']?.toString().includes('json') ? answer.json() : answer.body, headers: answer.headers, code: answer.headers['content-type']?.toString().includes('json') ? answer.json().error?.code : undefined };
};
const records = `/api/v1/bases/${baseId}/tables/${tableId}/records`;
const path = (text: string): string => text.replace(/:(\w+)/g, (_, name: string) => ({ baseId, tableId, interfaceId, pageId, formId: newId('view'), fileNumber: '1', version: '1' })[name] ?? newId(name.replace(/Id$/, '') as 'user'));

describe('every route', () => {
  it('that is not public refuses a stranger, whatever the request holds', async () => {
    for (const route of routeList.filter((one) => one.guard.kind !== 'public')) {
      now += 60_000;
      expect((await send(route.method, path(route.path), own, route.method === 'GET' ? undefined : {})).status, route.name).toBe(401);
    }
    expect(audits).toEqual([]);
  });
  it('that changes something refuses requests without our origin or CSRF token', async () => {
    for (const route of routeList.filter((one) => one.method !== 'GET')) {
      const url = path(route.path);
      const { origin: _, ...withoutOrigin } = signedInHeaders;
      expect((await send(route.method, url, withoutOrigin, {})).code, route.name).toBe('wrongCsrfToken');
      expect((await send(route.method, url, { ...signedInHeaders, origin: 'http://evil.example' }, {})).code, route.name).toBe('wrongCsrfToken');
      if (route.guard.kind !== 'public') expect((await send(route.method, url, { ...own, cookie }, {})).code, route.name).toBe('wrongCsrfToken');
    }
  });
  it('refuses tokens unless it allows them, and writing with a read token', async () => {
    for (const route of routeList) {
      const read = await send(route.method, path(route.path), { host: own.host, authorization: token('read') }, route.method === 'GET' ? undefined : {});
      if (route.tokens !== 'read') expect(read.code, route.name).toBe('notAllowed');
      expect((await send(route.method, path(route.path), { host: own.host, authorization: token('unknown'), cookie }, route.method === 'GET' ? undefined : {})).code, route.name).toBe('notSignedIn');
    }
  });
  it('with a guard answers notFound to those who see nothing there, notAllowed to those who may only read', async () => {
    for (const route of routeList) {
      if (route.guard.kind !== 'permission') continue;
      allowed = new Set();
      expect((await send(route.method, path(route.path), signedInHeaders, route.method === 'GET' ? undefined : {})).code, route.name).toBe(route.guard.scope === 'installation' ? 'notAllowed' : 'notFound');
      if (route.guard.permissions.every((one) => one === 'record.read')) continue;
      allowed = new Set(['record.read']);
      expect((await send(route.method, path(route.path), signedInHeaders, route.method === 'GET' ? undefined : {})).code, route.name).toBe('notAllowed');
    }
  });
});

describe('giving and taking rights in a base', () => {
  it('is also open to those who manage access on the workspace, everything else about access is not', async () => {
    allowed = new Set();
    managesWorkspace = true;
    const opened: string[] = [];
    for (const route of routeList.filter((one) => one.guard.kind === 'permission' && one.guard.permissions.includes('access.manage') && one.guard.scope === 'baseId')) {
      const { code } = await send(route.method, path(route.path), signedInHeaders, route.method === 'GET' ? undefined : {});
      if (code !== 'notFound') opened.push(route.name);
    }
    expect(opened.sort()).toEqual(['grantInBase', 'grantSeparateInBase', 'listBaseAccess', 'listBaseFormLinks', 'readSharing', 'revokeInBase', 'revokeSeparateInBase', 'shareInterface']);
  });
});

describe('a page in the address', () => {
  const doors = routeList.filter((one) => one.doors);
  it('is refused by every route that does not take one, before the handler hears of it', async () => {
    handle = () => { throw new Error('The handler was reached'); };
    for (const route of routeList.filter((one) => !one.doors && one.guard.kind !== 'public')) {
      for (const query of [`page=${pageId}`, 'item=1', 'draft=1'].filter((one) => !route.query || one !== 'draft=1')) {
        now += 60_000;
        const { code } = await send(route.method, `${path(route.path)}?${query}`, signedInHeaders, route.method === 'GET' ? undefined : {});
        expect(['invalidRequest', 'notAllowed', 'notFound'], `${route.name} ${query}`).toContain(code);
      }
    }
  });
  it('decides instead of the base: the same right counts only through the page that gives it', async () => {
    const seen: unknown[] = [];
    handle = (_, input) => { seen.push(input.door); return {}; };
    for (const route of doors) {
      allowed = new Set(route.guard.kind === 'permission' ? ['record.read', ...route.guard.permissions] : []);
      const ask = async (query: string) => { now += 60_000; return (await send(route.method, `${path(route.path)}?${query}`, signedInHeaders, route.method === 'GET' ? undefined : {})).code; };
      expect(await ask(`page=${newId('page')}`), route.name).toBe('notFound');
      expect(await ask('page=nonsense'), route.name).toBe('notFound');
      expect(await ask(`page=${pageId}&page=${pageId}`), route.name).toBe('notFound');
      expect(await ask('draft=1'), route.name).toBe('invalidRequest');
      expect(await ask(`page=${pageId}&item=40`), route.name).toBe('invalidRequest');
      // The empty body can still be wrong, but only somebody who may use the route is told so.
      expect(['invalidRequest', undefined], route.name).toContain(await ask(`page=${pageId}&item=3&draft=1`));
      allowed = new Set(['record.create', 'record.update', 'record.delete', 'comment.create', 'export']);
      expect(await ask(`page=${pageId}`), `${route.name} without reading`).toBe('notFound');
    }
    expect(new Set(seen.map((door) => JSON.stringify(door)))).toEqual(new Set([JSON.stringify({ via: 'page', pageId, draft: true, item: 3 })]));
  });
  it('is not for tokens, and a guard asks for the base when there is none', async () => {
    const read = (query: string) => send('GET', `${records}/${newId('record')}${query}`, { host: own.host, authorization: token('write') });
    expect([(await read(`?page=${pageId}`)).code, (await read('')).status]).toEqual(['notAllowed', 200]);
  });
});

describe('the pipeline', () => {
  it('asks for the password again where the route says so', async () => {
    state.confirmed = false;
    expect((await send('DELETE', `/api/v1/users/${newId('user')}`)).code).toBe('passwordNeeded');
    expect((await send('POST', records, signedInHeaders, { records: [{ fields: {} }] })).status).toBe(200);
  });
  it('lets someone without a required second factor only set it up', async () => {
    state.mustSetUpSecondFactor = true;
    expect((await send('GET', '/api/v1/workspaces')).code).toBe('secondFactorNeeded');
    expect((await send('POST', '/api/v1/me/totp')).status).toBe(200);
  });
  it('only reads while viewing as another user', async () => {
    state.viewing = true;
    expect((await send('POST', records, signedInHeaders, { records: [{ fields: {} }] })).code).toBe('notAllowed');
    expect((await send('POST', `${records}/query`, signedInHeaders, {})).status).toBe(200);
    expect((await send('DELETE', '/api/v1/session/view-as')).status).toBe(200);
  });
  it('treats wrong IDs and a table of another base as missing', async () => {
    for (const url of [`/api/v1/bases/${newId('base')}/tables/${tableId}/records/${newId('record')}`, `/api/v1/bases/${baseId}/tables/${newId('table')}/records/${newId('record')}`, `${records}/recX`, `${records}/${newId('user')}`]) {
      expect((await send('GET', url)).code, url).toBe('notFound');
    }
  });
  it('checks the content last and says where it is wrong', async () => {
    expect((await send('POST', records, signedInHeaders, { records: [{ fields: {}, extra: 1 }] })).body.error).toMatchObject({ code: 'invalidRequest', path: ['records', 0] });
    expect((await send('POST', records, { ...signedInHeaders, 'content-type': 'application/json' })).code).toBe('invalidRequest');
    const { status } = await app.inject({ method: 'POST', url: records, headers: { ...signedInHeaders, 'content-type': 'application/json' }, payload: '{"a":' }).then((one) => ({ status: one.statusCode }));
    expect(status).toBe(400);
  });
  it('slows down strangers and says when to come back', async () => {
    for (let count = 0; count < 60; count += 1) expect((await send('GET', '/api/v1/setup', own)).status).toBe(200);
    const refused = await send('GET', '/api/v1/setup', own);
    expect(refused).toMatchObject({ status: 429, headers: { 'retry-after': '60' } });
    now += 60_000;
    expect((await send('GET', '/api/v1/setup', own)).status).toBe(200);
  });
  it('also counts wrong tokens', async () => {
    const guess = () => app.inject({ method: 'GET', url: '/api/v1/workspaces', headers: { host: own.host, authorization: token('unknown') } });
    for (let round = 0; round < 60; round += 1) await Promise.all(Array.from({ length: 100 }, guess));
    expect((await guess()).statusCode).toBe(429);
  });
  it('counts each request of a person once', async () => {
    for (let round = 0; round < REQUESTS_PER_MINUTE.session; round += 100) {
      const answers = await Promise.all(Array.from({ length: 100 }, () => send('POST', records, signedInHeaders, { records: [{ fields: {} }] })));
      expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
    }
    expect((await send('POST', records, signedInHeaders, { records: [{ fields: {} }] })).status).toBe(429);
  });
  it('refuses unknown host names, so another website cannot point its name here', async () => {
    expect((await send('GET', '/api/v1/setup', { host: 'evil.example' })).status).toBe(400);
  });
});

describe('answers', () => {
  it('carry the security headers, also errors and unknown addresses', async () => {
    for (const url of ['/api/v1/setup', '/api/v1/workspaces', '/nothing', '/api/v1/nothing']) {
      const { headers } = await send('GET', url, own);
      expect(headers['content-security-policy'], url).toContain("script-src 'self'");
      expect(headers, url).toMatchObject({ 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'x-frame-options': 'DENY' });
    }
  });
  it('are the same for an address that cannot be read or is too long', async () => {
    for (const url of ['/%zz', '/api/v1/bases/%zz/x', `/api/v1/bases/${'a'.repeat(300)}`]) {
      const { body, headers, code } = await send('GET', url, own);
      expect(code, url).toBe('invalidRequest');
      expect(headers['content-security-policy'], url).toContain("script-src 'self'");
      expect(logs.at(-1), url).toMatchObject({ route: 'unknown', userId: null });
      expect(JSON.stringify(body)).not.toContain('zz');
    }
    expect((await send('GET', '/%zz', { host: 'evil.example' })).body.error.message).toContain('not known under this name');
    for (let round = 0; round < REQUESTS_PER_MINUTE.all.address; round += 100) await Promise.all(Array.from({ length: 100 }, () => send('GET', '/%zz', own)));
    expect((await send('GET', '/%zz', own)).status).toBe(429);
    expect((await send('GET', '/api/v1/setup', own)).status).toBe(429);
  });
  it('hide unexpected errors behind an ID that is in the log', async () => {
    handle = () => { throw new Error('SQLITE says secret cell value'); };
    const { body, status } = await send('GET', '/api/v1/workspaces');
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(logs.at(-1)).toMatchObject({ requestId: body.error.requestId, route: 'listWorkspaces', userId });
  });
  it('set and remove the session cookie', async () => {
    handle = () => new SessionAnswer('new-secret', 3600, { ok: true });
    const set = String((await send('POST', '/api/v1/session', own, { email: 'a@example.com', password: 'x' })).headers['set-cookie']);
    expect(set).toMatch(/^session=new-secret; Max-Age=3600; Path=\/; HttpOnly; SameSite=Strict$/);
    handle = () => new SessionAnswer(null, 0, {});
    expect(String((await send('DELETE', '/api/v1/session')).headers['set-cookie'])).toContain('session=;');
  });
  it('never show HTML or SVG as a page', async () => {
    handle = () => new FileAnswer({ stream: Readable.from(['<script>']), filename: 'ä "x".html', mediaType: 'text/html' });
    const { headers } = await send('GET', `${records}/${newId('record')}/fields/${newId('field')}/attachments/${newId('attachment')}`);
    expect(headers['content-type']).toBe('application/octet-stream');
    expect(headers['content-disposition']).toBe(`attachment; filename="_ _x_.html"; filename*=UTF-8''%C3%A4%20%22x%22.html`);
    expect(headers['content-security-policy']).toContain('sandbox');
    expect(fileHeaders({ filename: 'a.svg', mediaType: 'image/svg+xml', size: 1 })['content-disposition']).toContain('attachment');
    for (const mediaType of ['image/svg+xml', 'application/pdf', 'text/plain']) expect(fileHeaders({ filename: 'a', mediaType, size: 1 })['content-type']).toBe('application/octet-stream');
    expect(fileHeaders({ filename: 'a.png', mediaType: 'image/png', size: 1 })).toMatchObject({ 'content-type': 'image/png', 'content-disposition': expect.stringMatching(/^attachment;/) });
    expect(fileHeaders({ filename: 'a\r\nset-cookie: x', mediaType: 'image/png', size: 1 })['content-disposition']).not.toMatch(/[\r\n]/);
  });
});

describe('the audit log', () => {
  it('gets one entry with the result, also when the work fails', async () => {
    handle = (_, input) => { input.note({ count: 2 }); };
    await send('POST', `${records}/delete`, signedInHeaders, { ids: [newId('record')] });
    allowed.add('record.delete');
    await send('POST', `${records}/delete`, signedInHeaders, { ids: [newId('record')] });
    handle = () => { throw new AppError('conflict', 'x'); };
    await send('POST', `${records}/delete`, signedInHeaders, { ids: [newId('record')] });
    expect(audits.map((entry) => entry.details)).toEqual([{ result: 'failed', reason: 'notAllowed' }, { count: 2, result: 'done' }, { result: 'failed', reason: 'conflict' }]);
    expect(audits[1]).toMatchObject({ action: 'deleteRecords', userId, targetId: tableId });
  });
  it('saves the entry with the change: once, in its transaction, with what was noted by then', async () => {
    allowed.add('record.delete');
    const remove = () => send('POST', `${records}/delete`, signedInHeaders, { ids: [newId('record')] });
    handle = (_, input) => { input.note({ count: 1 }); transact(); expect(audits).toHaveLength(1); transact(); };
    expect((await remove()).status).toBe(200);
    // The change is there, so the entry says so, whatever happens after it.
    handle = () => { transact(); throw new Error('later'); };
    expect((await remove()).status).toBe(500);
    // Work with an entry of its own gets none at its transactions.
    handle = (_, input) => { input.auditItself(); transact(); input.auditWritten(); };
    await remove();
    // Nor does an export, whose entry comes at the end.
    handle = (_, input) => { input.auditLater(); transact(); };
    await remove();
    expect(audits.map(({ details }) => details)).toEqual([{ count: 1, result: 'done' }, { result: 'done' }]);
  });
  it('names only an ID that was checked as the target', async () => {
    const secret = 'sharetable_token_abcdefghijklmnopqrstuvwxyz012345';
    expect((await send('DELETE', `/api/v1/me/tokens/${secret}`)).code).toBe('notFound');
    const target = newId('user');
    state.confirmed = false;
    await send('DELETE', `/api/v1/users/${target}`);
    expect(audits.map(({ action, targetId }) => [action, targetId])).toEqual([['removeToken', null], ['removeUser', target]]);
  });
  it('gets no entry for a stranger whose request is not valid', async () => {
    expect((await send('POST', '/api/v1/session', own, {})).code).toBe('invalidRequest');
    expect((await send('POST', '/api/v1/session', { host: own.host }, {})).code).toBe('wrongCsrfToken');
    expect(audits).toEqual([]);
    expect(logs).toHaveLength(2);
  });
  it('waits for work that goes on after the answer', async () => {
    allowed.add('export');
    let finish: (details: Record<string, unknown>) => void = () => undefined;
    handle = (_, input) => { finish = input.auditLater(); };
    await send('POST', `/api/v1/bases/${baseId}/tables/${tableId}/exports`, signedInHeaders, { viewId: null });
    expect(audits).toEqual([]);
    finish({ records: 12 });
    expect(audits).toMatchObject([{ action: 'export', details: { records: 12, result: 'done' } }]);
  });
  it('records a failed sign-in, but no line for a stranger at other routes', async () => {
    handle = () => { throw new AppError('notSignedIn', 'x'); };
    await send('POST', '/api/v1/session', own, { email: 'a@example.com', password: 'my secret' });
    await send('GET', '/api/v1/users', own);
    expect(audits).toHaveLength(1);
    expect(JSON.stringify([audits, logs])).not.toContain('my secret');
  });
});
