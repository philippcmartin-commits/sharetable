import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ExportState, Id } from '@sharetable/shared';
import { recoverExportsAtStart } from '../../src/handlers/exports.ts';
import { accountPorts } from '../../src/handlers/accounts.ts';
import { auditOf, MINUTE } from '../accounts/world.ts';
import { baseId, p, t, tables, where } from '../records/fixture.ts';
import { parseCsv } from '../exports/fixture.ts';
import { contentSite } from './contentSite.ts';
import type { ContentSite, Member } from './contentSite.ts';

const { projects, tasks } = tables;
const place = `${projects}/exports`;
interface Site extends ContentSite {
  /** Role and the export permission, as an admin would give it. */ exporter(name: string, role?: string): Promise<Member>;
  /** Starts one and waits until it is written. */ make(who: Member, viewId?: string): Promise<string>;
}
async function start(): Promise<Site> {
  const s = await contentSite();
  const job = s.create(tasks, { [t.title]: 'secret job' });
  s.create(projects, { [p.name]: 'House', [p.budget]: 5, [p.tasks]: [job] });
  s.create(projects, { [p.name]: 'secret house, "big" red', [p.budget]: 7 });
  return {
    ...s,
    async exporter(name, role = 'editor') {
      const one = await s.member(name, role);
      s.w.db.prepare("INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_at) VALUES (?, 'user', ?, 'base', ?, 'export', 't')").run(newId('grant'), one.id, baseId);
      return one;
    },
    async make(who, viewId) {
      const { body, status } = await who.send('POST', place, { viewId: viewId ?? null });
      expect([status, body]).toEqual([200, { id: expect.stringMatching(/^exp/), status: 'running' }]);
      await s.exports.settled();
      return `${place}/${body.id}`;
    },
  };
}
/** Stops the writing right before its file, until the test lets it go on. */
function pause(s: ContentSite): { reached: Promise<void>; goOn: () => void } {
  const [reached, free] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const { save } = s.exportFiles;
  s.exportFiles.save = async (...args) => { reached.resolve(); await free.promise; return save.apply(s.exportFiles, args); };
  return { reached: reached.promise, goOn: free.resolve };
}
const rule = (s: ContentSite, who: Member, fieldId: Id<'field'>) => s.w.db.prepare("INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, 'user', ?, ?, 'hidden')").run(newId('rule'), who.id, fieldId);
const results = (s: ContentSite, action = 'export') => auditOf(s.w, action).map(({ userId, targetId, details }) => ({ userId, targetId, ...details }));

it('an export is started, asked about and downloaded, and the audit log has both', async () => {
  const s = await start();
  const eva = await s.exporter('Eva');
  const path = await s.make(eva);
  const { body: state } = await eva.send('GET', `${path}/state`) as { body: ExportState };
  expect(state).toMatchObject({ status: 'ready', records: 2, filename: 'Table 0 2026-12-25.csv', expiresAt: '2026-12-25T11:00:00.000Z' });
  const down = await eva.send('GET', path);
  expect(Object.fromEntries(down.headers)).toMatchObject({ 'content-type': 'application/octet-stream', 'content-disposition': expect.stringMatching(/^attachment; filename="Table 0 2026-12-25\.csv"/), 'content-length': String(state.size), 'cache-control': 'no-store' });
  const [header, ...lines] = parseCsv(Buffer.from(down.text, 'latin1').toString());
  expect(header?.slice(0, 4)).toEqual(['name', 'status', 'tags', 'budget']);
  expect(lines.map((line) => line[0])).toEqual(['House', 'secret house, "big" red']);
  const exportId = state.id;
  expect(results(s)).toEqual([{ userId: eva.id, targetId: projects, exportId, viewId: null, records: 2, result: 'done' }]);
  expect(results(s, 'downloadExport')).toEqual([{ userId: eva.id, targetId: exportId, tableId: projects, result: 'done' }]);
});
it('two people with different rights get different files of the same table', async () => {
  const s = await start();
  const [eva, ben] = [await s.exporter('Eva'), await s.exporter('Bert')];
  rule(s, ben, p.budget);
  for (const [table, field] of [[projects, p.name], [tasks, t.title]] as const) s.w.db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), ben.id, table, JSON.stringify(where(field, 'doesNotContain', 'secret')));
  const [all, some] = [(await eva.send('GET', await s.make(eva))).text, (await ben.send('GET', await s.make(ben))).text];
  expect(all).toMatch(/budget[^]*secret job[^]*secret house/);
  expect(some).toContain('House');
  expect(some).not.toMatch(/budget|secret/);
  expect(results(s).map((entry) => (entry as { records?: number }).records)).toEqual([1, 2]);
});

describe('refused', () => {
  it('are people without the permission, without a role, and a stale password', async () => {
    const s = await start();
    const [eva, viewer, stranger] = [await s.exporter('Eva'), await s.member('Vera', 'viewer'), await s.member('Sam', null)];
    expect((await viewer.send('POST', place, { viewId: null })).code).toBe('notAllowed');
    expect((await stranger.send('POST', place, { viewId: null })).code).toBe('notFound');
    s.w.wait(11 * MINUTE);
    expect((await eva.send('POST', place, { viewId: null })).code).toBe('passwordNeeded');
    expect(s.w.db.prepare('SELECT count(*) AS n FROM exports').get()).toEqual({ n: 0 });
    expect(results(s)).toHaveLength(3);
    expect(results(s).every((entry) => (entry as { result?: string }).result === 'failed')).toBe(true);
  });
  it('are downloads of someone else, of a guessed ID, too late, and by an admin looking through the eyes of the owner', async () => {
    const s = await start();
    const [eva, ben, olga] = [await s.exporter('Eva'), await s.exporter('Bert'), await s.member('Olga', 'owner')];
    const path = await s.make(eva);
    const answers = [await ben.send('GET', path), await olga.send('GET', path), await eva.send('GET', `${place}/${newId('export')}`), await ben.send('GET', `${path}/state`)];
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
    s.w.allow(olga.id, 'access.manage', baseId);
    expect((await olga.send('POST', `/api/v1/bases/${baseId}/view-as`, { userId: eva.id })).status).toBe(200);
    expect((await olga.send('GET', path)).code).toBe('notAllowed');
    expect((await olga.send('POST', place, { viewId: null })).code).toBe('notAllowed');
    s.w.wait(60 * MINUTE - 1);
    expect((await eva.send('GET', path)).status).toBe(200);
    s.w.wait(1);
    expect((await eva.send('GET', path)).text).toBe(answers[0]?.text);
  });
  it('is a second one at the same time, and a download before the end', async () => {
    const s = await start();
    const eva = await s.exporter('Eva');
    const { goOn } = pause(s);
    const { body } = await eva.send('POST', place, { viewId: null });
    expect((await eva.send('POST', place, { viewId: null })).code).toBe('alreadyRunning');
    expect((await eva.send('GET', `${place}/${body.id}/state`)).body).toMatchObject({ status: 'running', records: null });
    expect((await eva.send('GET', `${place}/${body.id}`)).code).toBe('conflict');
    goOn();
    await s.exports.settled();
    expect((await eva.send('GET', `${place}/${body.id}`)).status).toBe(200);
  });
});

const losses: [string, string, string][] = [
  ['the role', 'DELETE FROM role_grants WHERE principal_id = ?', 'notFound'], ['the permission', 'DELETE FROM separate_grants WHERE principal_id = ?', 'notAllowed'],
  ['the account', "UPDATE users SET status = 'suspended' WHERE id = ?", 'notSignedIn'],
];
it.each(losses)('someone who loses %s before the download gets nothing', async (_, sql, code) => {
  const s = await start();
  const eva = await s.exporter('Eva');
  const path = await s.make(eva);
  s.w.db.prepare(sql).run(eva.id);
  const answer = await eva.send('GET', path);
  expect(answer.text).not.toContain('House');
  // The access service refuses a suspended account, also where a session is still open.
  expect(code === 'notSignedIn' ? ['notSignedIn', 'notFound'] : [code]).toContain(answer.code);
});
it.each(losses)('someone who loses %s while it is written has a failed export, with an entry in the audit log', async (_, sql) => {
  const s = await start();
  const eva = await s.exporter('Eva');
  const { reached, goOn } = pause(s);
  const { body } = await eva.send('POST', place, { viewId: null });
  await reached;
  s.w.db.prepare(sql).run(eva.id);
  goOn();
  await s.exports.settled();
  expect(s.w.db.prepare('SELECT status, problem, storage_name FROM exports').all()).toEqual([{ status: 'failed', problem: 'changed', storage_name: null }]);
  expect(results(s)).toEqual([{ userId: eva.id, targetId: projects, exportId: body.id, viewId: null, failed: true, reason: 'changed', result: 'failed' }]);
});
it('an export cut off by a stop of the server is in the audit log after the next start', async () => {
  const s = await start();
  const eva = await s.exporter('Eva');
  const exportId = newId('export');
  s.w.db.prepare("INSERT INTO exports (id, table_id, user_id, filename, status, field_ids, rights, created_at, expires_at) VALUES (?, ?, ?, 'a.csv', 'running', '[]', 'r', 't', '2027')").run(exportId, projects, eva.id);
  await recoverExportsAtStart(s.store, s.exportFiles, accountPorts(s.w.accounts).audit);
  expect(results(s)).toEqual([{ userId: eva.id, targetId: projects, exportId, viewId: null, reason: 'stopped', result: 'failed' }]);
  expect((await eva.send('GET', `${place}/${exportId}/state`)).body).toMatchObject({ status: 'failed', problem: 'stopped' });
});
