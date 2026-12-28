import { join } from 'node:path';
import { newId, ROUTES } from '@sharetable/shared';
import type { Id, Route, RouteName } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { clockRounds, hourly } from '../../src/app/jobs.ts';
import { savedAlone } from '../../src/db/together.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import { folderSource } from '../../src/data/moving/parcel/folder.ts';
import { Progress } from '../../src/data/moving/progress.ts';
import { unpackParcel } from '../../src/data/moving/unpack/unpack.ts';
import { fullBase } from './full.ts';
import type { Full } from './full.ts';
import { packed } from './parcels.ts';

const NAME = 'Halfway in';
let s: Full;
let base: string;
let work: Promise<unknown>;
let goOn: () => void;
const idOf = (sql: string): string => String(s.db.prepare(sql).get(base)?.['id']);
beforeAll(async () => {
  s = await fullBase();
  const { folder } = await packed(s.db, s.base as Id<'base'>, join(s.folder, 'attachments'));
  const source = folderSource(folder);
  const arrived = Promise.withResolvers<void>();
  const wait = Promise.withResolvers<void>();
  goOn = wait.resolve;
  // Comparing is the last step. By then everything else is there.
  const progress = new Progress();
  const { store, files } = s.running.parts;
  work = savedAlone(() => unpackParcel({ db: s.db, files, use: new StorageUse(), clock: () => s.clock.ms }, {
    source: { ...source, async *lines(tableId) { if (progress.phase === 'comparing') { arrived.resolve(); await wait.promise; } yield* source.lines(tableId); } },
    workspaceId: s.workspaceId as Id<'workspace'>, userId: s.ada, name: NAME, people: { match: 'names' }, storageBytes: 1e9, opening: () => undefined,
  }, progress));
  work.catch(() => undefined);
  await Promise.race([arrived.promise, work]);
  base = String(s.db.prepare('SELECT id FROM bases WHERE arriving = 1').get()?.['id']);
  expect(store.memory.schema(base as Id<'base'>)).toBeNull();
}, 30_000);

describe('a base that is still arriving', () => {
  it('is unknown to every route, also for whoever brings it here', async () => {
    const inTable = (what: string) => `SELECT x.id FROM ${what} x JOIN tables t ON t.id = x.table_id WHERE t.base_id = ? ORDER BY t.position, x.id LIMIT 1`;
    const params: Record<string, string> = {
      baseId: base, tableId: idOf('SELECT id FROM tables WHERE base_id = ? ORDER BY position LIMIT 1'), fieldId: idOf(inTable('fields')), recordId: idOf(inTable('records')), viewId: idOf(inTable('views')),
      interfaceId: idOf('SELECT id FROM interfaces WHERE base_id = ?'), pageId: idOf('SELECT p.id FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?'), automationId: idOf('SELECT id FROM automations WHERE base_id = ?'),
      formId: idOf("SELECT v.id FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? AND v.type = 'form'"), attachmentId: idOf('SELECT a.id FROM attachments a JOIN fields f ON f.id = a.field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?'),
      workspaceId: s.workspaceId, userId: s.guest, commentId: newId('comment'), exportId: newId('export'), grantId: newId('grant'), ruleId: newId('rule'), runId: newId('run'), secretId: newId('secret'), formLinkId: newId('formLink'),
      snapshotId: newId('snapshot'), moveId: newId('move'), roleId: newId('role'), groupId: newId('group'), sessionId: newId('session'), inviteId: newId('invite'), tokenId: newId('token'), item: '0', buttonId: 'go',
    };
    for (const [name, id] of Object.entries(params)) expect(id, name).not.toBe('undefined');
    let inside = 0;
    for (const [name, route] of Object.entries(ROUTES) as [RouteName, Route][]) {
      // These would end Ada's session, or nothing in them is about a base.
      if (['signOut', 'removeUser', 'removeWorkspace', 'readLive'].includes(name) || route.guard.kind === 'public') continue;
      const path = route.path.replace('/api/v1', '').replace(/:(\w+)/g, (_, param: string) => params[param] ?? `no value for ${param}`);
      const send = (to: string) => s.send('ada', route.method, to, route.method === 'GET' || route.method === 'DELETE' ? undefined : {});
      const { status, body } = await send(path);
      const text = JSON.stringify(body ?? {});
      expect(text, name).not.toContain(NAME);
      expect(text, name).not.toContain(base);
      if (!route.path.includes(':baseId') && !route.path.includes(':tableId')) continue;
      inside += 1;
      // The same answer as for a base that never was.
      const nowhere = await send(path.replace(base, newId('base')));
      expect({ status, body }, name).toEqual({ status: nowhere.status, body: nowhere.body });
      expect(status, name).not.toBe(200);
    }
    expect(inside).toBeGreaterThan(80);
  });
  it('is unknown where a request names it in its content', async () => {
    const access = { principal: { type: 'user', id: s.guest }, scope: { level: 'base', id: base }, role: 'owner' };
    const table = idOf('SELECT id FROM tables WHERE base_id = ? LIMIT 1');
    const answers = [
      await s.send('ada', 'POST', '/trash/restore', { id: base }), await s.send('ada', 'PUT', `${s.inBase}/access`, access), await s.send('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, access),
      await s.send('ada', 'POST', '/me/tokens', { name: 'T', canWrite: true, baseIds: [base] }), await s.send('ada', 'POST', `${s.inBase}/order`, { id: table, before: null }),
      await s.send('ada', 'POST', `${s.inBase}/tables/${s.things}/fields`, { name: 'Over there', type: 'link', options: { tableId: table } }),
    ];
    for (const { status, body } of answers) { expect(status, JSON.stringify(body)).not.toBe(200); expect(JSON.stringify(body)).not.toContain(NAME); }
    expect(s.db.prepare('SELECT count(*) AS n FROM role_grants WHERE scope_id = ?').get(base)).toEqual({ n: 0 });
  });
  it('is left alone by every job, and is there afterwards', async () => {
    const problems: unknown[] = [];
    const failed = (job: string, error: unknown): void => { problems.push([job, error]); };
    s.clock.ms += 40 * 86_400_000;
    await hourly(s.running.parts, failed);
    await clockRounds(s.running.parts, failed)();
    expect(problems).toEqual([]);
    expect(s.db.prepare('SELECT count(*) AS n FROM snapshots WHERE base_id = ?').get(base)).toEqual({ n: 0 });
    expect(s.db.prepare('SELECT count(*) AS n FROM runs').get()).toEqual({ n: 0 });
    goOn();
    await work;
    s.running.parts.store.memory.schemaChanged(base as Id<'base'>);
    await s.signIn('ada');
    expect((await s.must('ada', 'GET', `/bases/${base}`)).name).toBe(NAME);
    expect((await s.must('ada', 'GET', `/bases/${base}/arrival`)).counts).toContainEqual({ what: 'files', there: 1, here: 1 });
  });
});
