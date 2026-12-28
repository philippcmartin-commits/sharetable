import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { newId, routeList } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { createAccessChanges } from '../../src/access/changes/index.ts';
import { createAccessService } from '../../src/access/service.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { UploadSlots } from '../../src/data/attachments/slots.ts';
import { Exports } from '../../src/data/exports/exports.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import { ReadBudget } from '../../src/data/query/budget.ts';
import { Cursors } from '../../src/data/query/cursors.ts';
import { pagePlaces } from '../../src/data/pages/stored.ts';
import { recordMatches } from '../../src/data/query/matches.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { accessHandlers } from '../../src/handlers/access.ts';
import { accountHandlers, accountPorts, sessionLook } from '../../src/handlers/accounts.ts';
import { attachmentHandlers } from '../../src/handlers/attachments.ts';
import { commentHandlers } from '../../src/handlers/comments.ts';
import { exportHandlers } from '../../src/handlers/exports.ts';
import { notificationHandlers } from '../../src/handlers/notifications.ts';
import { recordHandlers } from '../../src/handlers/records.ts';
import type { ArrivalLimits } from '../../src/http/arrival.ts';
import type { LogEntry } from '../../src/http/ports.ts';
import { buildServer } from '../../src/http/server.ts';
import type { Handlers } from '../../src/http/server.ts';
import type { LiveOptions } from '../../src/live/limits.ts';
import { Live } from '../../src/live/live.ts';
import type { Recalculate } from '../../src/data/memory/stage.ts';
import { add, world } from '../accounts/world.ts';
import type { World } from '../accounts/world.ts';
import { baseId, fillDatabase, gate, recalculate } from '../records/fixture.ts';
import { createRecords } from '../../src/data/records/write.ts';

const ends: (() => Promise<void>)[] = [];
afterAll(async () => { for (const end of ends) await end(); });

export interface Reply { status: number; code: string | undefined; body: any; text: string; headers: Headers }
export interface Member { id: Id<'user'>; headers: Record<string, string>; send(method: string, path: string, body?: unknown): Promise<Reply> }
export interface ContentSite {
  w: World; store: RecordStore; port: number; logs: LogEntry[]; limits: { fileBytes: number; storageBytes: number; records: number };
  /** How often open connections were told that rights changed. */ told: { count: number }; onDisk(): string[];
  slots: UploadSlots; exports: Exports; exportFiles: FileFolder; exportHours: { hours: number };
  live: Live; /** What the live part wrote to the log. */ liveLogs: string[]; /** How often it looked at a session, by cookie. */ looks: Map<string, number>; close(): Promise<void>;
  /** Someone with this role in the base, signed in. */ member(name: string, role: string | null): Promise<Member>;
  create(tableId: Id<'table'>, fields: Record<string, unknown>): Id<'record'>;
}

/** Accounts, access rules, records and files as in the real server, behind a real port of this computer. */
export async function contentSite(more: { arrival?: ArrivalLimits; live?: Partial<LiveOptions>; recalculate?: Recalculate } = {}): Promise<ContentSite> {
  const w = world();
  fillDatabase(w.db);
  const root = mkdtempSync(join(tmpdir(), 'sharetable-handlers-'));
  const accessStore = createAccessStore(w.db);
  const access = createAccessService({ store: accessStore, recordMatches: (...asked) => recordMatches(store, ...asked) });
  const now = () => w.accounts.clock().getTime();
  const store = new RecordStore({ db: w.db, clock: now, recalculate: more.recalculate ?? recalculate, maxRecordsInMemory: 1000, gatesNow: () => { const gateFor = access.createGates({ via: 'base' }, 'app'); return (userId) => gateFor({ kind: 'user', userId, sessionId: newId('session') }); }, onListenerError: (error) => { throw error; } });
  const limits = { fileBytes: 1000, storageBytes: 1_000_000, records: 1000 };
  const readLimits = () => ({ tokenRecordsPerHour: 1000, sessionRecordsPerHour: limits.records, pageWithoutExport: 100 });
  const budget = new ReadBudget({ limits: readLimits, clock: now, onFirstRefusal: () => {} });
  const reads = { store, cursors: new Cursors(now), budget };
  const exportRoot = mkdtempSync(join(tmpdir(), 'sharetable-handlers-exports-'));
  const [exportFiles, exportHours] = [new FileFolder(exportRoot), { hours: 1 }];
  const use = new StorageUse();
  const exports = new Exports({ store, use, files: exportFiles, limits: () => ({ ...limits, ...exportHours }), onError: (error) => { throw error; } });
  const slots = new UploadSlots(use);
  const context = { exports, exportFiles, store, createGate: access.createGate, files: new FileFolder(root), slots, limits: () => limits, reads, copies: { files: new FileFolder(root), use, storageBytes: () => limits.storageBytes } };
  const missing = Object.fromEntries(routeList.map(({ name }) => [name, () => { throw new Error(`${name} is not part of this test`); }])) as unknown as Handlers;
  const logs: LogEntry[] = [];
  const told = { count: 0 };
  const accounts = { ...w.accounts, access };
  const rights = accessHandlers({ accounts, store: accessStore, changes: createAccessChanges({ store: accessStore, now: w.accounts.clock }), accessChanged: () => { told.count++; } });
  const allowedHosts: string[] = [];
  const liveLogs: string[] = [];
  const looks = new Map<string, number>();
  const look = sessionLook(w.accounts);
  const live = new Live({ store, readLimits, createGate: access.createGate, access, session: (secret) => { looks.set(secret, (looks.get(secret) ?? 0) + 1); return look(secret); }, log: (text) => liveLogs.push(text), options: { delayMs: 10, ...more.live } });
  const notices = notificationHandlers({ ...context, access, serverZone: 'UTC', inboxChanged: (userId) => { live.inboxChanged(userId); } });
  const app = await buildServer({
    ports: { access, ...accountPorts(w.accounts), baseOf: (id) => store.memory.baseOf(id), ...pagePlaces(store.db), log: (entry) => logs.push(entry), now },
    handlers: { ...missing, ...accountHandlers(w.accounts), ...rights, ...attachmentHandlers(context), ...commentHandlers(context), ...exportHandlers(context), ...recordHandlers(context), ...notices }, https: false, allowedHosts, uploadLimit: () => limits.fileBytes, live, ...(more.arrival ? { arrival: more.arrival } : {}),
  });
  const origin = await app.listen({ port: 0, host: '127.0.0.1' });
  ends.push(async () => { await exports.close(); await app.close(); for (const folder of [root, exportRoot]) rmSync(folder, { recursive: true, force: true }); });
  allowedHosts.push(new URL(origin).host);
  return {
    w, store, live, liveLogs, looks, close: () => app.close(), logs, limits, told, slots, exports, exportFiles, exportHours, port: Number(new URL(origin).port),
    onDisk: () => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name),
    create: (tableId, fields) => createRecords(store, gate(), { tableId, records: [{ fields }] }).records[0]?.id ?? 'recX',
    async member(name, role) {
      const { id, session } = await add(w, name);
      if (role) w.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, ?, 't')").run(newId('grant'), id, baseId, role);
      const headers = { origin, cookie: `session=${session.secret}`, 'x-csrf-token': session.csrfToken };
      return {
        id, headers,
        async send(method, path, body) {
          const json = body !== undefined && !(body instanceof FormData);
          const answer = await fetch(`${origin}${path.startsWith('/api') ? path : `/api/v1/bases/${baseId}/tables/${path}`}`, {
            method, headers: { ...headers, ...(json ? { 'content-type': 'application/json' } : {}) }, ...(body === undefined ? {} : { body: json ? JSON.stringify(body) : body as FormData }),
          });
          const isJson = answer.headers.get('content-type')?.includes('json');
          const text = Buffer.from(await answer.arrayBuffer()).toString(isJson ? 'utf8' : 'latin1');
          const parsed = isJson ? JSON.parse(text) : undefined;
          return { status: answer.status, code: parsed?.error?.code, body: parsed, text, headers: answer.headers };
        },
      };
    },
  };
}
export function formWith(content: string, filename: string, type = 'image/png'): FormData {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(content, 'latin1')], { type }), filename);
  return form;
}
