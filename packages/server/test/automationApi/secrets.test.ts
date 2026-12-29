import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { SecretSummary } from '@toastable/shared';
import { purgeTrash } from '../../src/data/structure/purge.ts';
import { emptyOwedLog } from '../../src/db/open.ts';
import { from, script } from '../automations/running.ts';
import { office, refused } from './office.ts';
import type { Office } from './office.ts';
import { readHeld } from '../readHeld.ts';

const VALUE = 'invented-Value-7391';
const secrets = (o: Office) => `${o.inBase}/secrets`;
const make = async (o: Office, name: string, value = VALUE, who = 'ada'): Promise<string> => (await o.must(who, 'POST', secrets(o), { name, value, sharing: { with: 'everybody' } })).id;
const list = async (o: Office, who = 'ada'): Promise<SecretSummary[]> => (await o.must(who, 'GET', secrets(o))).secrets;
const read = (o: Office, ...names: string[]) => o.secretValues(names);
/** Everything in the data folder as one text, with the log of the database that is not in the file yet. */
const everything = async (folder: string): Promise<string> => (await Promise.all(readdirSync(folder, { recursive: true }).map((name) => join(folder, String(name))).filter((path) => statSync(path).isFile() && !path.endsWith('lock'))
  .map(readHeld))).map((file) => file.toString('latin1')).join('\n');
const stored = (o: Office, name: string): string => String(o.db.prepare('SELECT value_encrypted FROM secrets WHERE name = ?').get(name)?.['value_encrypted']);

it('is made, listed, replaced and removed, and scripts get what was set last', async () => {
  const o = await office();
  const ben = await o.person('ben', 'editor', { scripts: true });
  const id = await make(o, 'API_KEY');
  o.clock.ms += 60_000;
  await make(o, 'another_1', 'second-value', 'ben');
  expect(await list(o)).toMatchObject([{ name: 'another_1', createdBy: { id: ben } }, { id, name: 'API_KEY', createdBy: { name: 'Ada' }, setBy: { name: 'Ada' }, createdAt: '2026-12-14T09:00:00.000Z', uses: 0, usedBy: [] }]);
  await o.must('ada', 'PUT', `${secrets(o)}/${id}`, { value: 'changed-value' });
  expect((await list(o))[1]).toMatchObject({ createdBy: { name: 'Ada' }, createdAt: '2026-12-14T09:00:00.000Z', setBy: { name: 'Ada' }, setAt: '2026-12-14T09:01:00.000Z' });
  expect(read(o, 'API_KEY', 'another_1')).toEqual({ API_KEY: 'changed-value', another_1: 'second-value' });
  await o.restart();
  expect(read(o, 'API_KEY')).toEqual({ API_KEY: 'changed-value' });
  await o.must('ada', 'DELETE', `${secrets(o)}/${id}`);
  expect(() => read(o, 'another_1', 'API_KEY')).toThrow('There is no secret “API_KEY” in this base any more');
  expect((await list(o)).map(({ name }) => name)).toEqual(['another_1']);
  for (const method of ['PUT', 'DELETE']) await refused(o.send('ada', method, `${secrets(o)}/${id}`, method === 'PUT' ? { value: VALUE } : undefined), 'notFound');
});

it('the value is in no answer, log, audit entry or file, whatever goes wrong with it', async () => {
  const o = await office();
  const texts: string[] = [];
  const send = async (method: string, path: string, body?: unknown) => { const reply = await o.send('ada', method, path, body); texts.push(JSON.stringify(reply)); return reply; };
  const { id } = (await send('POST', secrets(o), { name: 'KEY', value: VALUE })).body;
  await send('PUT', `${secrets(o)}/${id}`, { value: `${VALUE}-new` });
  // Taken, a wrong name, too long, half a character, the wrong place, the wrong kind, a secret that is not there.
  const wrong = [{ name: 'KEY', value: VALUE }, { name: `1 ${VALUE}`, value: VALUE }, { name: 'B', value: VALUE.repeat(600) }, { name: 'B', value: `${VALUE}\ud800` }, { name: 'B', value: VALUE, more: VALUE }, { name: 'B', value: [VALUE] }];
  for (const body of wrong) expect((await send('POST', secrets(o), body)).status).toBeGreaterThanOrEqual(400);
  expect((await send('PUT', `${secrets(o)}/${newId('secret')}`, { value: VALUE })).code).toBe('notFound');
  // The entry in the audit log can't be written, so the server has an error of its own to log.
  o.db.exec("CREATE TRIGGER full BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'disk is full'); END");
  expect((await send('PUT', `${secrets(o)}/${id}`, { value: VALUE })).status).toBe(500);
  expect((await send('POST', secrets(o), { name: 'C', value: VALUE })).status).toBe(500);
  o.db.exec('DROP TRIGGER full');
  // One that does not open any more.
  o.db.prepare("UPDATE secrets SET value_encrypted = replace(value_encrypted, 'v1.', 'v1.A') WHERE id = ?").run(id);
  let error: unknown;
  try { read(o, 'KEY'); } catch (thrown) { error = thrown; }
  texts.push(String(error), JSON.stringify(error));
  expect(String(error)).toMatch(/“KEY” can't be opened/);
  await send('GET', secrets(o));
  const audit = o.db.prepare('SELECT action, target_id, details FROM audit_log').all();
  texts.push(JSON.stringify(audit));
  // Two that worked and seven that were refused. The two that could not be written down did not happen.
  expect(audit.filter((row) => /Secret$/.test(String(row['action'])))).toHaveLength(9);
  // Neither its name: whoever reads the log need not have access to the base.
  expect(JSON.stringify(audit)).not.toContain('KEY');
  expect(audit).toContainEqual(expect.objectContaining({ action: 'createSecret', target_id: id }));
  await o.running.stop();
  texts.push(await everything(o.folder));
  expect(texts.at(-1)).toContain('"route":"createSecret"');
  for (const form of [VALUE, Buffer.from(VALUE).toString('base64').slice(0, -3), Buffer.from(VALUE).toString('hex'), encodeURIComponent(VALUE)]) expect(texts.filter((text) => text.includes(form))).toEqual([]);
});

it('one that is replaced or removed is gone from the file, also the encrypted text and also while the server runs', async () => {
  const o = await office();
  const old: string[] = [];
  const ids: string[] = [];
  // Long ones fill pages of their own, and many make the database move rows from page to page.
  for (let count = 0; count < 24; count += 1) {
    ids.push(await make(o, `S_${count}`, `${VALUE}-${count}-`.repeat(count % 3 === 0 ? 400 : 1)));
    old.push(stored(o, `S_${count}`));
  }
  const traces = async () => { const all = await everything(o.folder); return old.filter((text) => all.includes(text.slice(20, 80)) || all.includes(text.slice(-60))).length; };
  expect(await traces()).toBe(24);
  for (const [index, id] of ids.entries()) {
    if (index % 2 === 0) await o.must('ada', 'DELETE', `${secrets(o)}/${id}`); else await o.must('ada', 'PUT', `${secrets(o)}/${id}`, { value: 'short-one' });
  }
  // Another program can hold the log for a moment. The server tries again as well (`db/log.ts`).
  await expect.poll(() => { emptyOwedLog(o.db); return traces(); }).toBe(0);
  // Everything else is as fast as before.
  expect(o.db.prepare('PRAGMA secure_delete').get()).toEqual({ secure_delete: 0 });
});

it('names are like those in code, once whatever the capitals, and values have 8 to 10,000 characters', async () => {
  const o = await office();
  for (const name of ['', ' KEY', 'my key', '1st', 'a-b', 'ä', 'K'.repeat(101), "x'); DROP TABLE secrets; --"]) await refused(o.send('ada', 'POST', secrets(o), { name, value: VALUE }), 'invalidRequest');
  for (const value of ['', '1234567', 'x'.repeat(10_001), null, 12_345_678]) await refused(o.send('ada', 'POST', secrets(o), { name: 'KEY', value }), 'invalidRequest');
  const id = await make(o, 'Api_Key', '12345678');
  await make(o, 'K'.repeat(100), '\u{1F511}\n "\\'.repeat(1400));
  expect(read(o, 'K'.repeat(100))['K'.repeat(100)]).toBe('\u{1F511}\n "\\'.repeat(1400));
  for (const name of ['Api_Key', 'API_KEY']) await refused(o.send('ada', 'POST', secrets(o), { name, value: VALUE }), 'conflict', /already a secret/);
  await refused(o.send('ada', 'PUT', `${secrets(o)}/${id}`, { value: '1234567' }), 'invalidRequest', /at least 8/);
  // A script has to write it as it is.
  expect(() => read(o, 'API_KEY')).toThrow('“API_KEY”');
  await o.must('ada', 'DELETE', `${secrets(o)}/${id}`);
  await make(o, 'API_KEY');
});

it('two people who make the same name at once: one of them has it', async () => {
  const o = await office();
  await o.person('ben', 'editor', { scripts: true });
  const tries = await Promise.all([['ada', 'KEY', 'value-of-ada'], ['ben', 'key', 'value-of-ben'], ['ada', 'Key', 'third-value'], ['ben', 'KEY', 'fourth-value']].map(([who = '', name, value]) => o.send(who, 'POST', secrets(o), { name, value })));
  expect(tries.map(({ code, status }) => code ?? status).sort()).toEqual([200, 'conflict', 'conflict', 'conflict']);
  const [only, ...others] = await list(o);
  expect(others).toEqual([]);
  const winner = tries.findIndex(({ status }) => status === 200);
  expect(read(o, only?.name ?? '')).toEqual({ [only?.name ?? '']: ['value-of-ada', 'value-of-ben', 'third-value', 'fourth-value'][winner] });
});

it('belongs to one base: nobody reaches it through another one, not even with the row copied', async () => {
  const o = await office();
  const id = await make(o, 'KEY');
  const other = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Elsewhere', timeZone: 'UTC' })).id as `app${string}`;
  expect((await o.must('ada', 'GET', `/bases/${other}/secrets`)).secrets).toEqual([]);
  await refused(o.send('ada', 'PUT', `/bases/${other}/secrets/${id}`, { value: 'value-from-outside' }), 'notFound');
  await refused(o.send('ada', 'DELETE', `/bases/${other}/secrets/${id}`), 'notFound');
  expect(() => o.secretValues(['KEY'], other)).toThrow('no secret “KEY”');
  expect(read(o, 'KEY')).toEqual({ KEY: VALUE });

  await o.must('ada', 'POST', `/bases/${other}/secrets`, { name: 'KEY', value: 'value-of-the-other' });
  o.db.prepare("UPDATE secrets SET value_encrypted = (SELECT value_encrypted FROM secrets WHERE id = ?) WHERE base_id = ?").run(id, other);
  expect(() => o.secretValues(['KEY'], other)).toThrow("can't be opened");
});

it('the list says which automations name it, and their names only to people who may see automations', async () => {
  const o = await office();
  await o.person('cleo', 'viewer', { scripts: true });
  for (const name of ['IN_DRAFT', 'IN_BOTH', 'BEFORE', 'NOBODY']) await make(o, name);
  const trigger = { type: 'recordCreated', tableId: o.tasks } as const;
  const loop = { id: newId('step'), description: '', type: 'repeat' as const, items: from('trigger', 'cells'), steps: [script('1', { secretNames: ['IN_BOTH', 'BEFORE'] })] };
  const id = await o.automation(trigger, [loop], 'Topsecret');
  await o.draft(id, { trigger, steps: [script('1', { secretNames: ['IN_BOTH', 'IN_DRAFT'] })] });
  const gone = await o.must('ada', 'POST', o.all, { name: 'Gone', draft: { trigger, steps: [script('1', { secretNames: ['NOBODY'] })] } });
  await o.must('ada', 'DELETE', `${o.all}/${gone.id}`);
  const used = { uses: 1, usedBy: [{ id, name: 'Topsecret' }] };
  expect(await list(o)).toMatchObject([{ name: 'BEFORE', ...used }, { name: 'IN_BOTH', ...used }, { name: 'IN_DRAFT', ...used }, { name: 'NOBODY', uses: 0, usedBy: [] }]);
  const seen = await list(o, 'cleo');
  expect(seen.map(({ uses, usedBy }) => [uses, usedBy])).toEqual([[1, []], [1, []], [1, []], [0, []]]);
  // Whatever a draft has in the place of the names.
  await o.must('ada', 'PATCH', `${o.all}/${id}`, { draft: { trigger, steps: [{ id: newId('step'), type: 'runScript', secretNames: { a: 1 } }, { id: newId('step'), type: 'runScript', secretNames: [null, 7] }] } });
  expect((await list(o)).map(({ uses }) => uses)).toEqual([1, 1, 0, 0]);
});

it('stays with a base in the trash, and goes for good with it', async () => {
  const o = await office();
  await make(o, 'KEY');
  await o.must('ada', 'DELETE', o.inBase);
  await refused(o.send('ada', 'GET', secrets(o)), 'notFound');
  expect(() => read(o, 'KEY')).toThrow('This base does not exist');
  await o.must('ada', 'POST', '/trash/restore', { id: o.base });
  expect(read(o, 'KEY')).toEqual({ KEY: VALUE });
  const text = stored(o, 'KEY');
  await o.must('ada', 'PUT', `${o.inBase}/allowed-addresses`, { addresses: [{ host: '192.168.0.10', port: 80 }] });
  await o.must('ada', 'DELETE', o.inBase);
  await purgeTrash(o.db, o.clock.ms + 40 * 86_400_000, 30);
  for (const table of ['bases', 'secrets', 'fetch_allow_list']) expect(o.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
  await expect.poll(async () => { emptyOwedLog(o.db); return (await everything(o.folder)).includes(text.slice(20, 60)); }).toBe(false);
});

it('a base has at most 200', async () => {
  const o = await office();
  const add = o.db.prepare("INSERT INTO secrets (id, base_id, name, value_encrypted, created_by, created_at, set_by, set_at) SELECT ?, ?, ?, 'x', id, 't', id, 't' FROM users LIMIT 1");
  for (let count = 0; count < 199; count += 1) add.run(newId('secret'), o.base, `S_${count}`);
  await make(o, 'LAST');
  await refused(o.send('ada', 'POST', secrets(o), { name: 'MORE', value: VALUE }), 'conflict', /at most 200/);
});
