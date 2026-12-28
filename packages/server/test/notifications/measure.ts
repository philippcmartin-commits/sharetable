/**
 * Not a test. What telling people costs: node packages/server/test/notifications/measure.ts
 * The whole server with its real access rules, 20 people with a record rule each; 50 records in one request get four people each.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import { start } from '../../src/app/start.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const running = await start({ data: folder, port: 0 });
const { db } = running.parts.store;
let [cookie, csrf] = ['', ''];
async function send(method: string, path: string, body?: unknown): Promise<any> {
  const answer = await fetch(`${running.url}/api/v1${path}`, { method, body: body === undefined ? null : JSON.stringify(body), headers: { origin: running.url, cookie, 'x-csrf-token': csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }) } });
  const [set] = answer.headers.getSetCookie();
  if (set) cookie = set.split(';')[0] ?? '';
  const json = await answer.json() as any;
  if (!answer.ok) throw new Error(`${method} ${path}: ${JSON.stringify(json)}`);
  if (json.csrfToken) csrf = json.csrfToken;
  return json;
}
await send('POST', '/setup', { code: running.setupCode, email: 'ada@example.com', name: 'Ada', password: 'quiet-Lantern-orbit-58' });
const workspace = (await send('POST', '/workspaces', { name: 'W' })).id;
const base = (await send('POST', `/workspaces/${workspace}/bases`, { name: 'B', timeZone: 'UTC' })).id;
const field = (name: string, type: string, options: object = {}) => ({ name, type, options });
const table = await send('POST', `/bases/${base}/tables`, { name: 'T', fields: [field('Name', 'text'), field('Silent', 'multiUser', { notify: false }), field('Loud', 'multiUser')] });
const [name, silent, loud] = table.fieldIds as [string, string, string];
const people = Array.from({ length: 20 }, () => newId('user'));
for (const [index, id] of people.entries()) {
  db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, 'x', 'active', 't')").run(id, `p${index}@example.com`, `P${index}`);
  db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, 'editor', 't')").run(newId('grant'), id, base);
  const rule = { match: 'all', items: [{ fieldId: name, operator: 'doesNotContain', value: 'secret' }] };
  db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), id, table.id, JSON.stringify(rule));
}
const records = `/bases/${base}/tables/${table.id}/records`;
const ids: string[] = (await send('POST', records, { records: Array.from({ length: 50 }, (_, index) => ({ fields: { [name]: `N${index}` } })) })).records.map((record: { id: string }) => record.id);
const median = (times: number[]): string => { const sorted = times.toSorted((a, b) => a - b); return `${(sorted[sorted.length >> 1] ?? 0).toFixed(1)} ms (slowest ${(sorted.at(-1) ?? 0).toFixed(1)})`; };
const taken: Record<string, number[]> = { [silent]: [], [loud]: [] };
for (let round = 0; round < 60; round += 1) for (const id of [silent, loud]) {
  const four = (index: number) => Array.from({ length: 4 }, (_, step) => people[(index + round * 4 + step) % people.length]);
  const body = { records: ids.map((record, index) => ({ id: record, fields: { [id]: four(index) } })) };
  const begin = performance.now();
  await send('PATCH', records, body);
  if (round >= 10) taken[id]?.push(performance.now() - begin);
}
console.log(`50 records, nobody is told: ${median(taken[silent] ?? [])}`);
console.log(`50 records, 200 new people are told: ${median(taken[loud] ?? [])}`);
console.log(`${String(db.prepare('SELECT count(*) AS n FROM notifications').get()?.['n'])} notifications`);
await running.stop();
rmSync(folder, { recursive: true, force: true });
