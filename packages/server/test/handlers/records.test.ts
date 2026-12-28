import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { newId, routeList } from '@sharetable/shared';
import type { Actor, Id } from '@sharetable/shared';
import { createAccessService } from '../../src/access/service.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import { ReadBudget } from '../../src/data/query/budget.ts';
import { Cursors } from '../../src/data/query/cursors.ts';
import { recordMatches } from '../../src/data/query/matches.ts';
import { removeOldKeys } from '../../src/data/records/idempotency.ts';
import { recordHandlers } from '../../src/handlers/records.ts';
import type { AuditEntry } from '../../src/http/ports.ts';
import { buildServer } from '../../src/http/server.ts';
import type { Handlers } from '../../src/http/server.ts';
import { baseId, c, options, p, t, tables, users, where, world } from '../records/fixture.ts';
import type { World } from '../records/fixture.ts';
import { Browser } from './client.ts';
import type { Method } from './client.ts';

/** The real server with the real access service. Only who is signed in is made up: the cookie holds the name. */
const { projects, tasks } = tables;
const at = '2026-12-25T00:00:00.000Z';
const records = (tableId: string) => `/bases/${baseId}/tables/${tableId}/records`;
let w: World;
let app: FastifyInstance;
let audit: AuditEntry[];
let limit: number;
const tokens = new Map<string, Extract<Actor, { kind: 'token' }>>();
const sessions = { ada: newId('session'), ben: newId('session') };

beforeEach(async () => {
  w = world();
  audit = [];
  limit = 100_000;
  tokens.clear();
  const store = createAccessStore(w.db);
  const access = createAccessService({ store, recordMatches: (...asked) => recordMatches(w.store, ...asked) });
  const clock = () => w.clock.ms;
  const budget = new ReadBudget({ limits: () => ({ tokenRecordsPerHour: 100, sessionRecordsPerHour: limit, pageWithoutExport: 100 }), clock, onFirstRefusal: () => {} });
  const context = { store: w.store, createGate: access.createGate, reads: { store: w.store, cursors: new Cursors(clock), budget }, copies: { files: { again: () => Promise.resolve(true), has: () => Promise.resolve(true) }, use: new StorageUse(), storageBytes: () => 1000 } };
  const missing = Object.fromEntries(routeList.map(({ name }) => [name, () => { throw new Error(`${name} is not part of this test`); }])) as unknown as Handlers;
  app = await buildServer({
    ports: {
      access, baseOf: (id) => w.store.memory.baseOf(id), baseOfInterface: () => null, interfaceOf: () => null, audit: (entry) => audit.push(entry), together: (_, work) => work(), log: () => {}, now: clock, csrfMatches: () => true, token: (secret) => tokens.get(secret) ?? null,
      sessionAgain: (id) => { const name = id === sessions.ada ? 'ada' as const : 'ben' as const; return { actor: { kind: 'user', userId: users[name], sessionId: id }, confirmed: true, mustSetUpSecondFactor: false }; },
      session: (name) => (name === 'ada' || name === 'ben' ? { actor: { kind: 'user', userId: users[name], sessionId: sessions[name] }, confirmed: true, mustSetUpSecondFactor: false } : null),
    },
    handlers: { ...missing, ...recordHandlers(context) }, https: false, allowedHosts: ['localhost:4300'], uploadLimit: () => 1000,
  });
  role(users.ada, 'owner');
  role(users.ben, 'editor');
});
/** Each answer has its own time of reading. */
const later: unknown = expect.any(Number);
function role(userId: Id<'user'>, name: string): void {
  w.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, ?, 't') ON CONFLICT DO UPDATE SET role = excluded.role").run(newId('grant'), userId, baseId, name);
}
/** Ben sees no record whose name contains "secret", in both tables. */
function hideSecrets(): void {
  for (const [table, field] of [[projects, p.name], [tasks, t.title]] as const) w.db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), users.ben, table, JSON.stringify(where(field, 'doesNotContain', 'secret')));
}
const hideField = (fieldId: Id<'field'>, access = 'hidden') => w.db.prepare("INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), users.ben, fieldId, access);
function send(who: 'ada' | 'ben', method: Method, url: string, body?: object, key?: string) {
  const browser = new Browser(app);
  browser.cookies.set('session', who);
  browser.csrf = 'any';
  return browser.send(method, url, body, key === undefined ? {} : { 'idempotency-key': key });
}
const count = (tableId: string) => Number(w.db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ? AND deleted_at IS NULL').get(tableId)?.['n']);
const keys = () => w.db.prepare('SELECT * FROM idempotency_keys').all();

describe('the routes for records', () => {
  it('create, read, change, find, tell the history of and delete a record, with names or IDs', async () => {
    const created = await send('ben', 'POST', records(projects), { records: [{ fields: { name: 'Roof', [p.budget]: 5 } }, { fields: {} }], namesInAnswer: true });
    expect(created.status).toBe(200);
    expect(created.body['records']).toMatchObject([{ number: 1, revision: 1, fields: { name: 'Roof', budget: 5, status: null } }, { number: 2 }]);
    const id = created.body['records'][0].id as string;
    const changed = await send('ben', 'PATCH', records(projects), { records: [{ id, fields: { status: 'done' }, ifRevision: 1 }], convertText: true });
    expect(changed.body).toMatchObject({ records: [{ id, revision: 2, fields: { [p.status]: { name: 'Done' }, [p.name]: 'Roof' } }] });
    expect((await send('ben', 'GET', `${records(projects)}/${id}`)).body).toEqual({ ...changed.body['records'][0], readAt: later });
    const found = await send('ben', 'POST', `${records(projects)}/query`, { filter: { match: 'all', items: [{ field: 'status', operator: 'is', value: options.done }] }, fields: ['name'], namesInAnswer: true });
    expect(found.body).toEqual({ records: [{ id, number: 1, revision: 2, createdAt: '2026-12-25T10:00:00.000Z', fields: { name: 'Roof' } }], cursor: null, readAt: later });
    const history = await send('ben', 'GET', `${records(projects)}/${id}/history`);
    expect(history.body['entries']).toMatchObject([{ kind: 'recordUpdated', by: { name: 'Ben' }, via: 'app' }, { kind: 'recordCreated' }]);
    expect((await send('ben', 'GET', `${records(projects)}/${id}/history?before=0`)).code).toBe('invalidRequest');
    const deleted = await send('ben', 'POST', `${records(projects)}/delete`, { ids: [id] });
    expect(deleted.body).toEqual({ ids: [id] });
    expect(audit).toMatchObject([{ action: 'deleteRecords', userId: users.ben, targetId: projects, details: { recordIds: [id], result: 'done' } }]);
    expect((await send('ben', 'GET', `${records(projects)}/${id}`)).status).toBe(404);
  });
  it('update or create by name and say which are new', async () => {
    const [roof] = w.create(projects, { [p.name]: 'Roof' });
    const answer = await send('ben', 'PUT', records(projects), { matchBy: ['name'], records: [{ fields: { name: 'Roof', budget: 7 } }, { fields: { [p.name]: 'Attic' } }], namesInAnswer: true });
    expect(answer.body['records']).toMatchObject([{ id: roof, fields: { budget: 7 } }, { fields: { name: 'Attic' } }]);
    expect(answer.body['created']).toEqual([answer.body['records'][1].id]);
  });
  it('name a refused field as the request did', async () => {
    const [id] = w.create(projects, { [p.name]: 'Roof' });
    const error = async (body: object, method: Method = 'POST') => { const { body: answer } = await send('ben', method, records(projects), body); return [answer['error'].code, ...answer['error'].path]; };
    expect(await error({ records: [{ fields: {} }, { fields: { budget: 'much' } }] })).toEqual(['invalidValue', 'records', 1, 'fields', 'budget']);
    expect(await error({ records: [{ fields: { [p.budget]: 'much' } }] })).toEqual(['invalidValue', 'records', 0, 'fields', p.budget]);
    expect(await error({ records: [{ fields: { nope: 1 } }] })).toEqual(['notFound', 'records', 0, 'fields', 'nope']);
    expect(await error({ records: [{ fields: { name: 'a', [p.name]: 'b' } }] })).toEqual(['invalidRequest', 'records', 0, 'fields', p.name]);
    expect(await error({ records: [{ id, fields: { nr: 5 } }] }, 'PATCH')).toEqual(['invalidValue', 'records', 0, 'fields', 'nr']);
    expect(await error({ matchBy: ['nope'], records: [{ fields: { name: 'a' } }] }, 'PUT')).toEqual(['notFound', 'matchBy', 0]);
    hideField(p.budget);
    hideField(p.name, 'readOnly');
    expect(await error({ records: [{ fields: { budget: 1 } }] })).toEqual(['notFound', 'records', 0, 'fields', 'budget']);
    expect(await error({ records: [{ fields: { name: 'x' } }] })).toEqual(['notAllowed', 'records', 0, 'fields', 'name']);
    expect(count(projects)).toBe(1);
  });
  it('need the role, and answer notFound to those who may not even read', async () => {
    const [id] = w.create(projects, { [p.name]: 'Roof' });
    role(users.ben, 'viewer');
    expect((await send('ben', 'POST', records(projects), { records: [{ fields: {} }] })).code).toBe('notAllowed');
    expect((await send('ben', 'GET', `${records(projects)}/${id}`)).status).toBe(200);
    role(users.ben, 'none');
    for (const [method, url, body] of [['POST', `${records(projects)}/query`, {}], ['GET', `${records(projects)}/${id}`], ['GET', `${records(projects)}/${id}/history`], ['POST', records(projects), { records: [{ fields: {} }] }]] as const) expect((await send('ben', method, url, body)).code).toBe('notFound');
  });
  it('don\'t read a table from the disk for someone who may not see it', async () => {
    w.create(projects, { [p.name]: 'Roof' });
    w.store.memory.schemaChanged(baseId, { tables: Object.values(tables), blank: new Set() });
    role(users.ben, 'none');
    for (const url of [`${records(projects)}/query`, `${records(projects)}/list`]) expect((await send('ben', 'POST', url, {})).code).toBe('notFound');
    expect(w.store.memory.loadedTables()).toEqual([]);
    expect((await send('ada', 'POST', `${records(projects)}/query`, {})).body['records']).toHaveLength(1);
    expect(w.store.memory.loadedTables()).toContain(projects);
  });
});

describe('answers to writes', () => {
  beforeEach(hideSecrets);
  it('show links as the person sees them', async () => {
    const [hidden, open] = w.create(tasks, { [t.title]: 'secret' }, { [t.title]: 'Dig' });
    const [id] = w.create(projects, { [p.name]: 'House', [p.tasks]: [hidden] });
    const answer = await send('ben', 'PATCH', records(projects), { records: [{ id, fields: { tasks: [open] } }] });
    expect(answer.body['records'][0].fields[p.tasks]).toEqual([{ id: open, name: 'Dig' }]);
    expect(w.cell(projects, id ?? 'recX', p.tasks)).toEqual([hidden, open]);
  });
  it('leave out a record that the own change moved out of sight, although it is saved', async () => {
    const [one, two] = w.create(projects, { [p.name]: 'One' }, { [p.name]: 'Two' });
    const answer = await send('ben', 'PATCH', records(projects), { records: [{ id: one, fields: { name: 'secret now' } }, { id: two, fields: { name: 'Two now' } }] });
    expect(answer.status).toBe(200);
    expect(answer.body['records'].map((record: { id: string }) => record.id)).toEqual([two]);
    expect(w.cell(projects, one ?? 'recX', p.name)).toBe('secret now');
  });
  it('to an upsert that meets a hidden record say nothing of it', async () => {
    const [hidden] = w.create(projects, { [p.name]: 'A secret', [p.budget]: 99 });
    w.db.prepare('UPDATE record_rules SET records = ? WHERE table_id = ?').run(JSON.stringify(where(p.budget, 'isEmpty')), projects);
    const answer = await send('ben', 'PUT', records(projects), { matchBy: ['name'], records: [{ fields: { name: 'A secret' } }] });
    expect(answer.body['created']).toHaveLength(1);
    expect(JSON.stringify(answer.body)).not.toContain(String(hidden));
    expect(answer.body['records'][0].fields[p.budget]).toBeNull();
  });
  it('count for the read limit, which refuses before anything is saved', async () => {
    limit = 3;
    const create = (length: number) => send('ben', 'POST', records(projects), { records: Array.from({ length }, () => ({ fields: {} })) });
    expect((await create(2)).status).toBe(200);
    const refused = await create(2);
    expect([refused.code, refused.body['error'].retryAfter]).toEqual(['readLimitReached', 3600]);
    expect(count(projects)).toBe(2);
    expect((await create(1)).status).toBe(200);
  });
  it('that cannot use names are refused before anything is saved', async () => {
    w.db.exec('DROP INDEX fields_name');
    w.db.prepare("UPDATE fields SET name = 'budget' WHERE id = ?").run(p.owner);
    w.store.memory.schemaChanged(baseId);
    expect((await send('ben', 'POST', records(projects), { records: [{ fields: {} }], namesInAnswer: true })).code).toBe('invalidRequest');
    expect(count(projects)).toBe(0);
  });
});

describe('an idempotency key', () => {
  const one = { records: [{ fields: { name: 'Roof' } }] };
  it('makes a repeated request do nothing and answer the same', async () => {
    const first = await send('ben', 'POST', records(projects), one, 'key-1');
    const again = await send('ben', 'POST', records(projects), one, 'key-1');
    expect(first.status).toBe(200);
    expect(again.body).toEqual({ ...first.body, readAt: later });
    expect(count(projects)).toBe(1);
    await send('ben', 'POST', records(projects), one, 'key-2');
    await send('ben', 'POST', records(projects), one);
    expect(count(projects)).toBe(3);
    const upsert = { matchBy: ['name'], records: [{ fields: { name: 'New' } }] };
    const created = await send('ben', 'PUT', records(projects), upsert, 'key-3');
    expect(created.body['created']).toHaveLength(1);
    expect((await send('ben', 'PUT', records(projects), upsert, 'key-3')).body).toEqual({ ...created.body, readAt: later });
    const id = first.body['records'][0].id as string;
    for (let round = 0; round < 2; round += 1) expect((await send('ben', 'POST', `${records(projects)}/delete`, { ids: [id] }, 'key-4')).body).toEqual({ ids: [id] });
    expect(audit.map((entry) => entry.details['repeated'])).toEqual([undefined, true]);
  });
  it('for another request, route or table is a mismatch', async () => {
    await send('ben', 'POST', records(projects), one, 'key');
    expect((await send('ben', 'POST', records(projects), { records: [{ fields: { name: 'Other' } }] }, 'key')).code).toBe('idempotencyMismatch');
    expect((await send('ben', 'POST', records(tasks), { records: [{ fields: {} }] }, 'key')).code).toBe('idempotencyMismatch');
    expect((await send('ben', 'POST', records(tables.contracts), one, 'key')).code).toBe('idempotencyMismatch');
    expect((await send('ben', 'POST', `${records(projects)}/delete`, { ids: [newId('record')] }, 'key')).code).toBe('idempotencyMismatch');
    expect(count(projects) + count(tasks)).toBe(1);
  });
  it('belongs to the person or the token', async () => {
    const secrets = ['a'.repeat(30), 'b'.repeat(30)];
    w.db.prepare("INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_at) VALUES (?, 'user', ?, 'base', ?, 'token.create', 't')").run(newId('grant'), users.ben, baseId);
    for (const secret of secrets) {
      const tokenId = newId('token');
      w.db.prepare('INSERT INTO api_tokens (id, user_id, name, secret_hash, can_write, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(tokenId, users.ben, 'T', secret, at);
      w.db.prepare('INSERT INTO api_token_bases VALUES (?, ?)').run(tokenId, baseId);
      tokens.set(secret, { kind: 'token', userId: users.ben, tokenId, baseIds: [baseId], canWrite: true });
    }
    await send('ben', 'POST', records(projects), one, 'key');
    await send('ada', 'POST', records(projects), { records: [{ fields: { name: 'Mine' } }] }, 'key');
    for (const secret of secrets) {
      const answer = await app.inject({ method: 'POST', url: `/api/v1${records(projects)}`, headers: { host: 'localhost:4300', authorization: `Bearer ${secret}`, 'idempotency-key': 'key' }, payload: { records: [{ fields: { name: secret } }] } });
      expect(answer.statusCode).toBe(200);
    }
    expect(count(projects)).toBe(4);
  });
  it('gives a repeat only what the person may see by then', async () => {
    hideSecrets();
    const body = { matchBy: ['name'], records: [{ fields: { name: 'One' } }, { fields: { name: 'Two' } }] };
    const first = await send('ben', 'PUT', records(projects), body, 'key');
    const [oneId, twoId] = first.body['created'] as [`rec${string}`, string];
    w.update(projects, oneId, { [p.name]: 'secret plan', [p.budget]: 99 });
    hideField(p.budget);
    const again = await send('ben', 'PUT', records(projects), body, 'key');
    expect(again.body).toMatchObject({ records: [{ id: twoId }], created: [twoId] });
    expect(JSON.stringify(again.body)).not.toMatch(new RegExp(`secret|${oneId}|${p.budget}`));
    role(users.ben, 'viewer');
    expect((await send('ben', 'PUT', records(projects), body, 'key')).code).toBe('notAllowed');
    role(users.ben, 'none');
    expect((await send('ben', 'PUT', records(projects), body, 'key')).code).toBe('notFound');
  });
  it('is not saved when the write is refused, and stores no values', async () => {
    expect((await send('ben', 'POST', records(projects), { records: [{ fields: { name: 'Roof' } }, { fields: { budget: 'x' } }] }, 'key')).code).toBe('invalidValue');
    expect(keys()).toEqual([]);
    await send('ben', 'POST', records(projects), { records: [{ fields: { name: 'Confidential' } }] }, 'key');
    expect(keys()).toHaveLength(1);
    expect(JSON.stringify(keys())).not.toContain('Confidential');
    w.db.exec("CREATE TRIGGER broken BEFORE INSERT ON idempotency_keys BEGIN SELECT RAISE(ABORT, 'no'); END");
    expect((await send('ben', 'POST', records(projects), one, 'other')).status).toBe(500);
    expect(count(projects)).toBe(1);
  });
  it('is forgotten after 24 hours and may not be empty or too long', async () => {
    await send('ben', 'POST', records(projects), one, 'key');
    w.clock.ms += 24 * 60 * 60_000 - 1;
    removeOldKeys(w.store);
    await send('ben', 'POST', records(projects), one, 'key');
    expect([count(projects), keys().length]).toEqual([1, 1]);
    w.clock.ms += 1;
    // Too old counts for nothing, also before anyone has cleaned up.
    await send('ben', 'POST', records(projects), one, 'key');
    expect([count(projects), keys().length]).toEqual([2, 1]);
    w.clock.ms += 24 * 60 * 60_000;
    removeOldKeys(w.store);
    expect(keys()).toEqual([]);
    for (const bad of ['', 'x'.repeat(201)]) expect((await send('ben', 'POST', records(projects), one, bad)).code).toBe('invalidRequest');
    expect((await send('ben', 'POST', records(projects), one, 'x'.repeat(200))).status).toBe(200);
  });
});

it('the access service explains a record rule with the stored record', () => {
  hideSecrets();
  const [open = 'recX', secret = 'recX'] = w.create(projects, { [p.name]: 'Open' }, { [p.name]: 'secret' });
  w.create(tables.contracts, { [c.title]: 'C' });
  const access = createAccessService({ store: createAccessStore(w.db), recordMatches: (...asked) => recordMatches(w.store, ...asked) });
  const ada: Actor = { kind: 'user', userId: users.ada, sessionId: sessions.ada };
  expect([open, secret].map((recordId) => access.explain(ada, users.ben, { recordId }).record?.allowed)).toEqual([true, false]);
});
