/**
 * Not a test. Times a sync on a whole server, and how long somebody in the other base waits meanwhile: node packages/server/test/syncs/measure.ts [records]
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Id } from '@toastable/shared';
import { passwordHasher } from '../../src/accounts/index.ts';
import { start } from '../../src/app/start.ts';

const MANY = Number(process.argv[2] ?? 50_000);
const data = mkdtempSync(join(tmpdir(), 'toastable-measure-'));
const nowhere = 'https://nowhere.invalid';
const running = await start({ data, port: 0, passwords: passwordHasher({ memoryKib: 8, passes: 1, parallelism: 1 }), key: { protection: null }, airtable: { api: nowhere, mcp: nowhere, loginHosts: [], web: { hosts: [] } } });
const { store, syncs } = running.parts;
const { db } = store;
let [cookie, csrf] = ['', ''];
async function ask(method: string, path: string, body?: unknown): Promise<any> {
  const answer = await fetch(`${running.url}/api/v1${path}`, { method, body: body === undefined ? null : JSON.stringify(body), headers: { origin: running.url, 'x-csrf-token': csrf, cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) } });
  const set = answer.headers.getSetCookie();
  if (set.length > 0) cookie = set.map((line) => line.split(';')[0]).join('; ');
  const reply = JSON.parse(await answer.text() || 'null');
  if (!answer.ok) throw new Error(`${method} ${path}: ${JSON.stringify(reply)}`);
  if (reply?.csrfToken) csrf = reply.csrfToken;
  return reply;
}
await ask('POST', '/setup', { code: running.setupCode, email: 'ada@example.com', name: 'Ada', password: 'invented-Words-17' });
const workspace = (await ask('POST', '/workspaces', { name: 'Studio' })).id;
const [from, into] = [(await ask('POST', `/workspaces/${workspace}/bases`, { name: 'Work', timeZone: 'UTC' })).id as Id<'base'>, (await ask('POST', `/workspaces/${workspace}/bases`, { name: 'Clients', timeZone: 'UTC' })).id];
const text = (name: string) => ({ name, type: 'text', options: {} });
const { id: table, fieldIds } = await ask('POST', `/bases/${from}/tables`, { name: 'Tasks', fields: [text('Name'), text('Notes'), { name: 'Hours', type: 'number', options: { precision: 1 } }, { name: 'When', type: 'dateTime', options: { format: 'iso', hour12: false, timeZone: null } }] }) as { id: Id<'table'>; fieldIds: Id<'field'>[] };
const [name, notes, hours, when] = fieldIds as [Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>];
const idOf = (nr: number) => `rec${String(nr).padStart(14, '0')}` as Id<'record'>;
const add = db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, '{}', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')");
db.exec('BEGIN');
for (let nr = 1; nr <= MANY; nr += 1) add.run(idOf(nr), table, nr, JSON.stringify({ [name]: `Task ${nr}`, [notes]: `Some words about number ${nr}`, [hours]: nr % 40, [when]: new Date(Date.UTC(2026, 0, 1) + nr * 3_600_000).toISOString() }));
db.prepare('UPDATE tables SET next_number = ? WHERE id = ?').run(MANY + 1, table);
db.exec('COMMIT');

// Their names are dates, so they are written anew when the base gets another time zone.
const dates = await ask('POST', `/bases/${from}/tables`, { name: 'Dates', fields: [{ name: 'At', type: 'dateTime', options: { format: 'iso', hour12: false, timeZone: null } }] });
const [date] = (await ask('POST', `/bases/${from}/tables/${dates.id}/records`, { records: [{ fields: { [dates.fieldIds[0]]: '2026-12-14T19:00:00.000Z' } }] })).records;
const link: Id<'field'> = (await ask('POST', `/bases/${from}/tables/${table}/fields`, { name: 'Date', type: 'link', options: { tableId: dates.id, withReverse: false, single: false } })).id;
for (let nr = 1; nr <= MANY; nr += 50) await ask('PATCH', `/bases/${from}/tables/${table}/records`, { records: Array.from({ length: Math.min(50, MANY + 1 - nr) }, (_, more) => ({ id: idOf(nr + more), fields: { [link]: [date.id] } })) });

/** Asks like a person who works in the other base, for as long as the sync has something to do. */
async function during(what: string): Promise<void> {
  const [waits, begin]: [number[], number] = [[], performance.now()];
  let isBusy = true;
  const done = syncs.quiet().then(() => { isBusy = false; });
  while (isBusy) {
    const at = performance.now();
    await ask('GET', `/bases/${from}`);
    waits.push(performance.now() - at);
  }
  await done;
  waits.sort((a, b) => a - b);
  const at = (part: number) => `${waits[Math.min(waits.length - 1, Math.floor(waits.length * part))]?.toFixed(0)} ms`;
  console.log(`${what}: ${((performance.now() - begin) / 1000).toFixed(1)} s. ${waits.length} answers meanwhile: half under ${at(0.5)}, 99 of 100 under ${at(0.99)}, slowest ${at(1)}`);
}
let at = performance.now();
const { id, tableId } = await ask('POST', `/bases/${into}/syncs`, { sourceTableId: table, fields: [...fieldIds.map((fieldId) => ({ fieldId, goesBack: true })), { fieldId: link, goesBack: false }] });
console.log(`Making it answers after ${(performance.now() - at).toFixed(0)} ms`);
await during(`A copy of ${MANY} records`);
console.log(`Records in the copy: ${String(db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ?').get(tableId)?.['n'])}`);
await ask('POST', `/bases/${into}/syncs/${id}/compare`);
await during('Comparing all of it without a difference');
store.transaction(from, { userId: null, via: 'import' }, (stage) => { for (let nr = 1; nr <= Math.min(5000, MANY); nr += 1) stage.setCell(table, idOf(nr), hours, 99, true); }, () => undefined);
await during('5,000 changes at once');
// Every date is shown on another clock, though no record changes.
at = performance.now();
await ask('PATCH', `/bases/${from}`, { timeZone: 'America/New_York' });
console.log(`Another time zone of the source answers after ${(performance.now() - at).toFixed(0)} ms`);
await during('The copy follows it, with every name of a date');
const copied = String(db.prepare('SELECT field_id FROM sync_fields WHERE sync_id = ? AND source_field_id = ?').get(id, link)?.['field_id']);
const names = db.prepare('SELECT cells ->> ? AS name, count(*) AS n FROM records WHERE table_id = ? GROUP BY 1').all(`$.${copied}`, tableId);
console.log(`Names in the copy: ${names.map((row) => `${String(row['n'])} times ${String(row['name'])}`).join(', ')}`);
at = performance.now();
await ask('PATCH', `/bases/${from}/tables/${table}/records`, { records: [{ id: idOf(1), fields: { [name]: 'One' } }] });
await syncs.quiet();
console.log(`One change is on the other side after ${(performance.now() - at).toFixed(0)} ms`);
await running.stop();
rmSync(data, { recursive: true, force: true });
