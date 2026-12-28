/**
 * Not a test. Times the overview of a real server and how long it holds up everybody else: node packages/server/test/overview/measure.ts [records] [events]
 * 20 bases with 10 tables each, half of the records in one table, 200 people with roles, a run for every tenth event, a file for every tenth record.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id, OverviewAnswer } from '@sharetable/shared';
import { start } from '../../src/app/start.ts';
import { inTransaction } from '../../src/db/open.ts';

const [RECORDS, EVENTS] = [Number(process.argv[2] ?? 200_000), Number(process.argv[3] ?? 500_000)];
const data = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const open = () => start({ data, port: 0, key: { protection: null } });
const first = await open();
const now = Date.now();
const time = (daysAgo: number): string => new Date(now - daysAgo * 86_400_000).toISOString();
const person = { email: 'ada@example.com', name: 'Ada', password: 'seven green boats at noon' };
await fetch(`${first.url}/api/v1/setup`, { method: 'POST', headers: { origin: first.url, 'content-type': 'application/json' }, body: JSON.stringify({ code: first.setupCode, ...person }) });
const { db } = first.parts.store;
const ada = String(db.prepare('SELECT id FROM users').get()?.['id']);
const [workspace, field] = [newId('workspace'), newId('field')];
const run = (sql: string, ...values: (string | number | null)[]): void => { db.prepare(sql).run(...values); };
const cells = JSON.stringify(Object.fromEntries(Array.from({ length: 20 }, (_, index) => [newId('field'), `Invented text ${index} of a usual length`])));
const changes = JSON.stringify({ [field]: { from: 'What was there before', to: 'What is there now, a little longer' } });
inTransaction(db, () => {
  run('INSERT INTO workspaces (id, name, position, created_at) VALUES (?, ?, 1, ?)', workspace, 'Studio', time(40));
  run("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'workspace', ?, 'owner', ?)", newId('grant'), ada, workspace, time(40));
  const people = Array.from({ length: 200 }, () => newId('user'));
  for (const id of people) run("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, 'Somebody', 'x', 'active', ?)", id, `${id}@example.com`, time(40));
  const tables: { id: Id<'table'>; base: Id<'base'>; files: Id<'field'>; numbers: number }[] = [];
  const automations: Id<'automation'>[] = [];
  for (let base = 0; base < 20; base += 1) {
    const baseId = newId('base');
    run("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, 'Europe/Berlin', ?, ?)", baseId, workspace, `Base ${base}`, base, time(40));
    for (const id of people) run("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, 'editor', ?)", newId('grant'), id, baseId, time(40));
    const automation = newId('automation');
    automations.push(automation);
    run("INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES (?, ?, 'A', '{}', 'off', 1, ?)", automation, baseId, time(40));
    run("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, '{}', 'published', ?)", automation, time(40));
    for (let table = 0; table < 10; table += 1) {
      const [id, files] = [newId('table'), newId('field')];
      tables.push({ id, base: baseId, files, numbers: 0 });
      run('INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, ?, ?, ?, ?)', id, baseId, `Table ${table}`, table, time(40));
      run("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, 'Files', 'attachment', '{}', 1, ?)", files, id, time(40));
    }
  }
  const record = db.prepare('INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, ?, ?, ?, ?)');
  const file = db.prepare("INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES (?, ?, ?, ?, 'a.pdf', 'application/pdf', 1000, 'x', ?)");
  for (let index = 0; index < RECORDS; index += 1) {
    const table = tables[index % 2 ? 0 : index / 2 % tables.length]!;
    const id = newId('record');
    record.run(id, table.id, table.numbers += 1, cells, time(35), time(35));
    if (index % 10 === 0) file.run(newId('attachment'), id, table.files, `f${index}`, time(35));
  }
  const event = db.prepare("INSERT INTO events (at, kind, base_id, table_id, record_id, revision, changes, cause) VALUES (?, 'recordUpdated', ?, ?, 'recX', 2, ?, ?)");
  const ran = db.prepare("INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?, ?, 1, ?, ?, '{}', 'succeeded', ?)");
  for (let index = 0; index < EVENTS; index += 1) {
    const [table, at] = [tables[index * 7 % tables.length]!, time(29 * (1 - index / EVENTS))];
    event.run(at, table.base, table.id, changes, JSON.stringify({ userId: people[index % 200]!, via: 'app' }));
    if (index % 10 === 0) ran.run(newId('run'), automations[index % 20]!, `k${index}`, changes, at);
  }
});
await first.stop();

const server = await open();
// Like a colleague who wants something every moment: how long until they get their turn.
let [longest, last, isOver] = [0, performance.now(), false];
const beat = (): void => { const at = performance.now(); longest = Math.max(longest, at - last); last = at; if (!isOver) setImmediate(beat); };
const signedIn = await fetch(`${server.url}/api/v1/session`, { method: 'POST', headers: { origin: server.url, 'content-type': 'application/json' }, body: JSON.stringify({ email: person.email, password: person.password }) });
const cookie = signedIn.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
await new Promise((resolve) => { setTimeout(resolve, 2000); });
last = performance.now();
beat();
const ask = async (what: string): Promise<OverviewAnswer> => {
  const began = performance.now();
  const answer = await (await fetch(`${server.url}/api/v1/overview`, { headers: { cookie } })).json() as OverviewAnswer;
  console.log(`${what}: ${(performance.now() - began).toFixed(0)} ms, counting ${answer.isCounting}, longest pause so far ${longest.toFixed(0)} ms`);
  return answer;
};
await ask('first answer');
const began = performance.now();
await server.parts.overview.settled();
console.log(`the count: ${(performance.now() - began).toFixed(0)} ms, longest pause so far ${longest.toFixed(0)} ms`);
const { workspaces } = await ask('answer with everything');
const bases = workspaces.flatMap((one) => one.bases);
console.log(`records ${bases.reduce((sum, { content }) => sum + (content?.records ?? 0), 0)}, changes ${bases.reduce((sum, { activity }) => sum + (activity?.changesPerDay.reduce((a, b) => a + b, 0) ?? 0), 0)}, runs ${bases.reduce((sum, { activity }) => sum + (activity?.runs ?? 0), 0)}, people ${bases[0]?.people}`);
isOver = true;
const plans = {
  'first event of the span': 'SELECT seq FROM events WHERE at >= 1 ORDER BY at LIMIT 1', 'a piece of events': 'SELECT table_id FROM events WHERE seq > 1 AND seq <= 2 GROUP BY table_id',
  'a piece of records': 'SELECT table_id FROM records WHERE rowid > 1 AND rowid <= 2 GROUP BY table_id', 'a piece of runs': 'SELECT automation_id FROM runs WHERE seq > 1 AND seq <= 2 GROUP BY automation_id',
  'a piece of files': 'SELECT f.table_id FROM attachments a JOIN fields f ON f.id = a.field_id WHERE a.rowid > 1 AND a.rowid <= 2 GROUP BY f.table_id',
};
for (const [what, sql] of Object.entries(plans)) console.log(`${what}: ${server.parts.store.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((row) => row['detail']).join('; ')}`);
await server.stop();
rmSync(data, { recursive: true, force: true });
