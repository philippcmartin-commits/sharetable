import { afterAll, beforeAll, expect, it } from 'vitest';
import { dayOf, newId } from '@sharetable/shared';
import type { Id, OverviewAnswer, OverviewBase } from '@sharetable/shared';
import type { Running } from '../../src/app/start.ts';
import { PASSWORD } from '../accounts/world.ts';
import { browser, dataFolder, firstAdmin, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';

/** A real server: Ada owns everything. Work has clients and projects, a file, a comment and something in the trash. Beside it is a base that is empty. */
let running: Running;
let ada: Browser;
let t: { workspaceId: string; baseId: string; clients: any; projects: any; gone: any; emptyId: string };
const must = async (who: Browser, method: string, path: string, body?: unknown): Promise<any> => {
  const reply = await who.send(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${reply.code}`);
  return reply.body;
};
const run = (sql: string, ...values: (string | number | null)[]): void => { running.parts.store.db.prepare(sql).run(...values); };
const grant = (principal: string, level: string, scope: string, role: string): void =>
  run("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, ?, ?, ?, ?, ?, 't')", newId('grant'), principal.startsWith('grp') ? 'group' : 'user', principal, level, scope, role);
async function person(name: string): Promise<{ id: Id<'user'>; web: Browser }> {
  const { accounts } = running.parts;
  const id = newId('user');
  accounts.data.users.add({ id, email: `${name}@example.com`, name, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: accounts.clock().toISOString() });
  const web = browser(running.url);
  await must(web, 'POST', '/session', { email: `${name}@example.com`, password: PASSWORD });
  return { id, web };
}
/** Asks as the page does: until nothing is counted any more. */
async function overview(who: Browser): Promise<OverviewAnswer> {
  let answer: OverviewAnswer = await must(who, 'GET', '/overview');
  while (answer.isCounting) { await running.parts.overview.settled(); answer = await must(who, 'GET', '/overview'); }
  return answer;
}
const text = (name: string) => ({ name, type: 'text', options: {} });

beforeAll(async () => {
  running = await startIn(dataFolder());
  const admin = await firstAdmin(running);
  ada = admin.ada;
  const { workspaceId, baseId } = admin;
  const tables = `/bases/${baseId}/tables`;
  const clients = await must(ada, 'POST', tables, { name: 'Clients', fields: [text('Name')] });
  const projects = await must(ada, 'POST', tables, { name: 'Projects', fields: [text('Title'), { name: 'Client', type: 'link', options: { tableId: clients.id } }, { name: 'Files', type: 'attachment', options: {} }] });
  const gone = await must(ada, 'POST', tables, { name: 'Gone', fields: [text('Name')] });
  const add = async (table: any, ...records: object[]): Promise<string[]> => (await must(ada, 'POST', `${tables}/${table.id}/records`, { records: records.map((fields) => ({ fields })) })).records.map((one: { id: string }) => one.id);
  const [nameField, [titleField, clientField, filesField]] = [clients.fieldIds[0], projects.fieldIds];
  const [client] = await add(clients, { [nameField]: 'Copper House' }, { [nameField]: 'Äpfel' });
  const [first, second, third] = await add(projects, { [titleField]: 'Poster', [clientField]: [client] }, { [titleField]: 'Sign', [clientField]: [client] }, { [titleField]: 'Booklet' });
  await add(gone, { [gone.fieldIds[0]]: 'Old' });
  const form = new FormData();
  form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), 'plan.pdf');
  const { id: file } = await must(ada, 'POST', `${tables}/${projects.id}/records/${first}/fields/${filesField}/attachments`, form);
  await must(ada, 'PATCH', `${tables}/${projects.id}/records`, { records: [{ id: first, fields: { [filesField]: [file] } }] });
  await must(ada, 'PATCH', `${tables}/${projects.id}/records`, { records: [{ id: second, fields: { [titleField]: 'Signs' } }] });
  // Uploaded and never saved with a record: nobody would find it in the base.
  run("INSERT INTO attachments (id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES (?, ?, 'waits', 'b.pdf', 'application/pdf', 5000, 'x', ?)", newId('attachment'), filesField, new Date().toISOString());
  await must(ada, 'POST', `${tables}/${projects.id}/records/${first}/comments`, { text: 'Looks good' });
  await must(ada, 'POST', `${tables}/${projects.id}/records/delete`, { ids: [third] });
  await must(ada, 'DELETE', `${tables}/${gone.id}`);
  const { id: emptyId } = await must(ada, 'POST', `/workspaces/${workspaceId}/bases`, { name: 'Empty one', timeZone: 'UTC' });
  t = { workspaceId, baseId, clients, projects, gone, emptyId };
  const [automation, day] = [newId('automation'), new Date().toISOString()];
  run("INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES (?, ?, 'Mover', '{}', 'on', 1, ?)", automation, t.baseId, day);
  run("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, '{}', 'published', ?)", automation, day);
  for (const [index, [status, at]] of ([['succeeded', day], ['failed', day], ['failed', '2020-01-01T00:00:00.000Z']] as const).entries()) {
    // The old one is older by its number, too.
    run("INSERT INTO runs (seq, id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?, ?, ?, 1, ?, '{}', '{}', ?, ?)", 10 - index, newId('run'), automation, `k${index}`, status, at);
  }
}, 60_000);
afterAll(async () => { await running.stop(); });

const bytesIn = (tableId: string): number => {
  const rows = running.parts.store.db.prepare('SELECT cells, computed FROM records WHERE table_id = ?').all(tableId);
  return rows.reduce((sum, { cells, computed }) => sum + Buffer.byteLength(String(cells)) + Buffer.byteLength(String(computed)), 0);
};

it('answers at once and says that it is still counting', async () => {
  const answer: OverviewAnswer = await must(ada, 'GET', '/overview');
  expect(answer).toMatchObject({ isCounting: true, countedAt: { content: null, activity: null }, days: { changes: 30, runs: 30 } });
  expect(answer.workspaces[0]?.bases[0]).toMatchObject({ name: 'Work', content: null, activity: null, people: null });
  expect(answer.workspaces[0]?.bases[0]?.tables.map(({ name, content }) => [name, content])).toEqual([['Clients', null], ['Projects', null]]);
});

it('counts records, trash, files, data and what happened', async () => {
  const { workspaces, countedAt, server } = await overview(ada);
  expect(countedAt.content).not.toBeNull();
  const [work, empty] = workspaces[0]?.bases as [OverviewBase, OverviewBase];
  const [clientBytes, projectBytes, goneBytes] = [t.clients, t.projects, t.gone].map(({ id }) => bytesIn(id)) as [number, number, number];
  expect(clientBytes).toBeGreaterThan(50);
  const [clients, projects, gone] = [
    { records: 2, trashed: 0, dataBytes: clientBytes, files: 0, fileBytes: 0 }, { records: 2, trashed: 1, dataBytes: projectBytes, files: 1, fileBytes: 10 }, { records: 0, trashed: 1, dataBytes: goneBytes, files: 0, fileBytes: 0 },
  ];
  expect(work.tables.map(({ content }) => content)).toEqual([clients, projects]);
  expect(work.trashedTables).toEqual({ tables: 1, content: gone });
  const all = { records: 4, trashed: 2, dataBytes: clientBytes + projectBytes + goneBytes, files: 1, fileBytes: 10 };
  expect(work).toMatchObject({ content: all, interfaces: 0, automations: 1, people: 1, lastChange: { user: { name: 'Ada' } } });
  // 6 new, 2 changed, 1 deleted. Linking two projects also changed the client, which is an event of its own in the same moment.
  const events = Number(running.parts.store.db.prepare("SELECT count(*) AS n FROM events WHERE base_id = ? AND kind LIKE 'record%'").get(t.baseId)?.['n']);
  expect(events).toBeGreaterThanOrEqual(9);
  expect(work.activity?.changesPerDay).toHaveLength(30);
  expect(work.activity?.today).toBe(dayOf(Date.now(), String(running.parts.store.db.prepare('SELECT time_zone FROM bases WHERE id = ?').get(t.baseId)?.['time_zone'])));
  expect(work.activity).toMatchObject({ comments: 1, runs: 2, failedRuns: 1, people: [{ user: { name: 'Ada' }, changes: events }] });
  expect(work.activity?.changesPerDay.reduce((a, b) => a + b, 0)).toBe(events);
  expect(empty).toMatchObject({ name: 'Empty one', tables: [], trashedTables: null, lastChange: null, content: { records: 0, dataBytes: 0 }, activity: { runs: 0, people: [] } });
  expect(server).toMatchObject({ bases: 2, content: all, closed: { bases: 0, content: { records: 0 } }, lastBackup: null });
  expect(server?.used.database).toBeGreaterThan(all.dataBytes);
});

it('counts each person with a role once, however they got it', async () => {
  const [byBase, byTable, outside, gone] = [await person('bo'), await person('cy'), await person('di'), await person('ed')];
  const group = (await must(ada, 'POST', '/groups', { name: 'Crew' })).id;
  await must(ada, 'PATCH', `/groups/${group}`, { userIds: [byBase.id, byTable.id, gone.id] });
  const { countPeople } = await import('../../src/access/people.ts');
  const { createAccessStore } = await import('../../src/data/access/store.ts');
  const { Breaks } = await import('../../src/data/moving/pace.ts');
  const count = () => countPeople(createAccessStore(running.parts.store.db), t.emptyId as Id<'base'>, new Breaks());
  expect(await count()).toBe(1);
  const { id: table } = await must(ada, 'POST', `/bases/${t.emptyId}/tables`, { name: 'One', fields: [text('Name')] });
  grant(byBase.id, 'base', t.emptyId, 'editor');
  grant(byTable.id, 'table', table, 'viewer');
  expect(await count()).toBe(3);
  grant(group, 'base', t.emptyId, 'viewer');
  expect(await count(), 'the third of the group').toBe(4);
  grant(gone.id, 'base', t.emptyId, 'none');
  expect(await count(), 'without who is shut out').toBe(3);
  run("UPDATE users SET status = 'suspended' WHERE id = ?", byBase.id);
  expect(await count(), 'without who is suspended').toBe(2);
  expect((await overview(outside.web)).workspaces).toEqual([]);
});

it.each(['field rule', 'record rule', 'role on a table'])('shows no number of a base to an owner from whom a %s hides something', async (what) => {
  const { id, web } = await person(`owner-${what.replaceAll(' ', '-')}`);
  grant(id, 'base', t.baseId, 'owner');
  expect((await overview(web)).workspaces[0]?.bases.map(({ name }) => name), 'as long as nothing is hidden').toEqual(['Work']);
  // An owner is only bound by rules on a table where they are something less.
  grant(id, 'table', t.clients.id, what === 'role on a table' ? 'none' : 'editor');
  const mine = { principal_type: 'user', principal_id: id };
  if (what === 'field rule') run('INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, ?, ?, ?, ?)', newId('rule'), mine.principal_type, id, t.clients.fieldIds[0], 'hidden');
  if (what === 'record rule') run('INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, ?, ?, ?, ?)', newId('rule'), mine.principal_type, id, t.clients.id, '"none"');
  const answer = await overview(web);
  expect(answer.workspaces).toEqual([{ id: t.workspaceId, name: 'Studio', bases: [], incomplete: 1 }]);
  expect(answer).not.toHaveProperty('server');
});

it('shows no number of a base to somebody who does not manage it', async () => {
  const { id, web } = await person('viewer');
  grant(id, 'base', t.baseId, 'viewer');
  expect((await overview(web)).workspaces).toEqual([{ id: t.workspaceId, name: 'Studio', bases: [], incomplete: 1 }]);
});

it('leaves a table in the trash out for an owner to whom it was closed', async () => {
  const { id, web } = await person('half');
  grant(id, 'base', t.baseId, 'owner');
  grant(id, 'table', t.gone.id, 'none');
  const [base] = (await overview(web)).workspaces[0]?.bases ?? [];
  expect(base).toMatchObject({ trashedTables: null, content: { records: 4, trashed: 1, dataBytes: bytesIn(t.clients.id) + bytesIn(t.projects.id) } });
  const [whole] = (await overview(ada)).workspaces[0]?.bases ?? [];
  const total = (one: OverviewBase | undefined): number => one?.activity?.changesPerDay.reduce((a, b) => a + b, 0) ?? 0;
  expect(total(whole) - total(base), 'the one record that was made there').toBe(1);
});

it('tells who only manages the settings how much there is, and no name', async () => {
  const { id, web } = await person('settings');
  running.parts.accounts.data.holders.grantInstallation(id, 'settings.manage', 't');
  const answer = await overview(web);
  expect(answer.workspaces).toEqual([]);
  expect(answer.server).toMatchObject({ bases: 2, content: { records: 4 }, closed: { bases: 2, content: { records: 4, fileBytes: 10 } } });
  expect(JSON.stringify(answer)).not.toMatch(/Studio|Work|Empty|Clients|Projects|Ada/);
});

it('is closed while somebody looks as somebody else', async () => {
  const { id } = await person('seen');
  grant(id, 'base', t.baseId, 'owner');
  await must(ada, 'POST', `/bases/${t.baseId}/view-as`, { userId: id });
  expect(await ada.send('GET', '/overview')).toMatchObject({ status: 403, code: 'notAllowed' });
  await must(ada, 'DELETE', '/session/view-as').catch(() => undefined);
});
