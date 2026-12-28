import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stemIn, stemOf } from '../../src/backup/names.ts';
import { waitingBase } from '../../src/data/automations/waiting.ts';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN, browser, startIn } from '../app/client.ts';
import { nextTurn } from '../automations/running.ts';
import { secretValues } from '../automationApi/secretValues.ts';
import { BACKUP_PASSWORD, SECRET, original, restoreFrom } from './original.ts';
import type { Original } from './original.ts';
import { changeByte, contentOf, folder, newSet, place } from './shelves.ts';

async function startRestored(o: Original, data: string) {
  const running = await startIn(data, { clock: () => o.clock.ms });
  const ada = browser(running.url);
  const must = async (method: string, path: string, body?: unknown) => {
    const reply = await ada.send(method, path, body);
    if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  await must('POST', '/session', { email: ADMIN.email, password: ADMIN.password });
  const column = async (tableId: string, fieldId: string): Promise<unknown[]> => (await must('POST', `${o.records(tableId)}/query`, {})).records.map((record: any) => record.fields[fieldId]);
  const settled = async () => { const runs = running.parts.store.db.prepare("SELECT 1 FROM runs WHERE status IN ('queued', 'running')"); while (waitingBase(running.parts.store.db) !== null || runs.get()) await nextTurn(); };
  return { running, ada, must, column, settled, db: running.parts.store.db };
}

it('with a password: everything is there on the new computer, nobody is signed in, and nothing starts until an admin says so', async () => {
  const o = await original();
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  expect(await o.take()).toMatchObject({ hasPassword: true, leftOut: null, folders: [{ path: o.target, copies: 1, problem: null, lastGood: { encrypted: true } }] });
  const cookie = o.cookieOf('ada');
  const counts = (db: Original['db']) => Object.fromEntries(['users', 'workspaces', 'bases', 'tables', 'fields', 'records', 'attachments', 'automations', 'secrets', 'comments', 'role_grants'].map((name) => [name, db.prepare(`SELECT count(*) AS n FROM ${name}`).get()?.['n']]));
  const [before, key] = [counts(o.db), o.running.parts.accounts.encryptionKey];

  const { data, text, error } = await restoreFrom(o.target, ['1', BACKUP_PASSWORD]);
  expect(error).toBeNull();
  expect(text).toContain('2 automations, emails and backups wait');
  expect(text).not.toContain('was not in this backup');
  expect(text).not.toContain(BACKUP_PASSWORD);

  const n = await startRestored(o, data);
  expect(n.running.setupCode).toBeNull();
  expect(counts(n.db)).toEqual(before);
  expect(n.running.parts.accounts.encryptionKey.equals(key)).toBe(true);
  expect(secretValues(n.running.parts, o.base as `app${string}`, ['API_KEY'])).toEqual({ API_KEY: SECRET });
  const [file] = (await n.must('POST', `${o.records(o.tasks)}/query`, {})).records[0].fields[o.files];
  expect(await (await fetch(new URL(file.url, n.running.url), { headers: { cookie: n.ada.cookie() } })).text()).toBe('Topsecret plan');

  const asked = async (path: string, headers: Record<string, string>) => (await fetch(`${n.running.url}/api/v1${path}`, { headers })).status;
  expect(await asked('/workspaces', { cookie })).toBe(401);
  expect(await asked(`/bases/${o.base}`, { authorization: `Bearer ${o.token}` })).toBe(401);
  const stranger = browser(n.running.url);
  expect((await stranger.send('POST', '/invites/accept', { secret: o.invite, name: 'Cleo', password: PASSWORD })).status).not.toBe(200);
  expect((await stranger.send('POST', '/forms/open', { secret: o.link.secret })).status).not.toBe(200);
  const isOn = (db: typeof n.db): unknown => db.prepare('SELECT is_on FROM view_links WHERE id = ?').get(o.viewLink)?.['is_on'];
  expect([isOn(n.db), isOn(o.db)]).toEqual([0, 1]);
  // All of that still works where the copy comes from.
  expect((await fetch(`${o.running.url}/api/v1/workspaces`, { headers: { cookie } })).status).toBe(200);
  expect((await o.open(o.link.secret)).status).toBe(200);

  const read = async (id: string) => (await n.must('GET', `${o.all}/${id}`));
  expect((await read(o.automation)).state).toBe('off');
  o.clock.ms += 5 * 3_600_000;
  await n.must('POST', o.records(o.tasks), { records: [{ fields: { [o.name]: 'Tent' } }] });
  await n.running.parts.post.round();
  await n.running.parts.backups.round();
  await n.settled();
  expect(await n.column(o.log, o.entry)).toEqual([]);
  expect((await n.must('GET', '/backups'))).toMatchObject({ restored: { automations: 2, copyFrom: expect.stringMatching(/^2026-12-14T/) }, folders: [{ lastGood: null, copies: 0 }], warnings: [] });
  expect((await n.ada.send('POST', '/backups/take')).code).toBe('conflict');

  await n.must('POST', '/session/confirm', { password: PASSWORD });
  expect((await n.must('POST', '/backups/end-restore-pause')).restored).toBeNull();
  expect([(await read(o.automation)).state, (await read(o.plan)).state, (await read(o.isOff)).state]).toEqual(['on', 'on', 'off']);
  await n.settled();
  // What came before that moment doesn't count: neither the record nor the times that have passed.
  expect(await n.column(o.log, o.entry)).toEqual([]);
  await n.must('POST', o.records(o.tasks), { records: [{ fields: { [o.name]: 'Boat' } }] });
  await n.settled();
  expect(await n.column(o.log, o.entry)).toEqual(['Boat']);
  expect((await n.ada.send('POST', '/backups/end-restore-pause')).code).toBe('conflict');
  expect(n.db.prepare("SELECT count(*) AS n FROM audit_log WHERE action IN ('restoreBackup', 'endRestorePause')").get()).toEqual({ n: 3 });

  // Its own place in the folder, so the two never touch each other's copies.
  const theirs = contentOf(o.target);
  await n.running.parts.backups.round();
  expect((await n.must('GET', '/backups')).folders).toMatchObject([{ problem: null, copies: 1, lastGood: { encrypted: true } }]);
  expect(readdirSync(o.target).filter((name) => name.startsWith('sharetable-'))).toHaveLength(2);
  expect(contentOf(o.target)).toMatchObject(theirs);
});

it('without a password: everything but what the key opens, and both sides say what that is', async () => {
  const o = await original();
  const state = await o.set({ folders: [o.target] });
  expect(state).toMatchObject({ hasPassword: false, leftOut: { secrets: 1, mailPassword: false, secondFactors: 0 } });
  await o.take();
  const all = readdirSync(o.target, { recursive: true }).map((name) => join(o.target, String(name))).filter((path) => statSync(path).isFile()).map((path) => readFileSync(path, 'latin1')).join('\n');
  const { encryptionKey } = o.running.parts.accounts;
  for (const secret of [SECRET, ...(['base64', 'base64url', 'hex', 'latin1'] as const).map((form) => encryptionKey.toString(form))]) expect(all).not.toContain(secret);
  const { data, text, error } = await restoreFrom(o.target, ['']);
  expect(error).toBeNull();
  expect(text).toContain('API_KEY (Work)');
  const n = await startRestored(o, data);
  expect(await n.column(o.tasks, o.name)).toEqual(['House']);
  expect((await n.must('GET', `${o.inBase}/secrets`)).secrets).toEqual([]);
  expect((await n.must('POST', `${o.inBase}/secrets`, { name: 'API_KEY', value: 'new-Value-1' })).id).toBeTruthy();
});

it('runs that were waiting or half done when the copy was made are not repeated', async () => {
  const o = await original();
  await o.settled();
  const insert = o.db.prepare(`INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?, ?, 1, ?, '{}', '{"userId":null,"via":"app"}', ?, '2026-12-14T09:00:00.000Z')`);
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  const p = place();
  // Written into the snapshot's source in one go with taking it, so the original has no time to run them.
  insert.run('runAAAAAAAAAAAAAA', o.automation, 'x:1', 'running');
  insert.run('runBBBBBBBBBBBBBB', o.automation, 'x:2', 'queued');
  const set = await newSet(BACKUP_PASSWORD, o.running.parts.accounts.encryptionKey);
  await p.round({ data: o.folder, folders: [{ id: 'x', path: p.target }], set });
  const { data, error } = await restoreFrom(p.target, ['', BACKUP_PASSWORD]);
  expect(error).toBeNull();
  const n = await startRestored(o, data);
  await n.settled();
  expect(n.db.prepare("SELECT DISTINCT status FROM runs WHERE id IN ('runAAAAAAAAAAAAAA', 'runBBBBBBBBBBBBBB')").all()).toEqual([{ status: 'interrupted' }]);
  expect(await n.column(o.log, o.entry)).toEqual([]);
});

/** A folder with one copy, without a server. */
async function oneCopy(password: string | null) {
  const p = place();
  if (password !== null) p.sets.push(await newSet(password));
  const files = [p.attach('one'), p.attach('two'), p.attach('three')];
  p.put('snapshots/bas/a.box', 'packed');
  await p.round();
  const [copy = ''] = p.copies();
  const answers = password === null ? [''] : ['', password];
  return { p, files, copy, answers };
}
const nothingIn = (data: string): boolean => !existsSync(data) || readdirSync(data).length === 0;

describe('refused, with nothing written', () => {
  it('a folder with something in it, a file, or one inside the backups', async () => {
    const { p, answers } = await oneCopy(null);
    const full = folder();
    writeFileSync(join(full, 'mine.txt'), 'x');
    for (const [data, words] of [[full, 'is not empty'], [join(full, 'mine.txt'), 'is not a folder'], [join(p.root, 'data'), 'outside of the folder'], [p.target, 'is not empty']] as const) {
      expect((await restoreFrom(p.target, answers, { data })).error?.message).toContain(words);
    }
    expect(contentOf(full)).toEqual({ 'mine.txt': expect.any(String) });
  });
  it('beside the copies there is room, because the data can lie in the same folder as they do', async () => {
    const { p, answers } = await oneCopy(null);
    const { data, error } = await restoreFrom(p.target, answers, { data: join(p.target, 'data') });
    expect(error).toBeNull();
    expect(existsSync(join(data, 'sharetable.db'))).toBe(true);
  });
  it('a wrong password, which can be typed again', async () => {
    const { p } = await oneCopy(BACKUP_PASSWORD);
    const wrong = await restoreFrom(p.target, ['', 'a', 'b', 'c', BACKUP_PASSWORD]);
    expect(wrong).toMatchObject({ error: { message: 'This password is wrong. Nothing was changed.' }, left: [BACKUP_PASSWORD] });
    expect(nothingIn(wrong.data)).toBe(true);
    const right = await restoreFrom(p.target, ['', 'a', BACKUP_PASSWORD]);
    expect(right.error).toBeNull();
    expect(right.text).not.toContain(BACKUP_PASSWORD);
  });
  it.each([null, BACKUP_PASSWORD])('one changed byte in the list, the database or the key (password: %s)', async (password) => {
    const { p, copy, answers } = await oneCopy(password);
    for (const part of password === null ? ['list', 'database'] : ['list', 'database', 'key']) {
      const path = join(p.root, 'copies', copy, part);
      const whole = readFileSync(path);
      for (const share of [0.01, 0.5, 0.99]) {
        changeByte(path, Math.floor(whole.length * share));
        const { data, error } = await restoreFrom(p.target, answers);
        expect(error?.message, `${part} at ${share}`).toMatch(/damaged/);
        expect(nothingIn(data)).toBe(true);
        writeFileSync(path, whole);
      }
      writeFileSync(path, whole.subarray(0, whole.length - 20));
      expect((await restoreFrom(p.target, answers)).error?.message, `${part} cut off`).toMatch(/damaged/);
      writeFileSync(path, whole);
    }
    expect((await restoreFrom(p.target, answers)).error).toBeNull();
  });
  it('the copy of another installation under this name, or of another copy', async () => {
    const [one, other] = [await oneCopy(null), await oneCopy(null)];
    for (const part of ['list', 'database']) {
      const path = join(one.p.root, 'copies', one.copy, part);
      const own = readFileSync(path);
      writeFileSync(path, readFileSync(join(other.p.root, 'copies', other.copy, part)));
      expect((await restoreFrom(one.p.target, [''])).error?.message, part).toMatch(/damaged/);
      writeFileSync(path, own);
    }
  });
  it('a list that names places elsewhere writes nowhere', async () => {
    const { p, copy, files } = await oneCopy(null);
    const path = join(p.root, 'copies', copy, 'list');
    const [, text = ''] = readFileSync(path, 'utf8').split('\n');
    for (const evil of ['../evil', '../../evil', 'C:/sharetable-evil', '//127.0.0.1/evil', 'snapshots/../../evil', 'sharetable.db', 'encryption.key']) {
      const changed = text.replace(files[0] ?? '', evil);
      expect(changed).not.toBe(text);
      writeFileSync(path, `ShareTable backup list 1 ${createHash('sha256').update(changed).digest('hex')}\n${changed}`);
      const around = folder();
      const { error } = await restoreFrom(p.target, [''], { data: join(around, 'a', 'data') });
      expect(error?.message, evil).toMatch(/damaged/);
      expect(contentOf(around)).toEqual({});
    }
  });
  it('a copy from a newer version', async () => {
    const { p, copy } = await oneCopy(null);
    const path = join(p.root, 'copies', copy, 'list');
    const changed = (readFileSync(path, 'utf8').split('\n')[1] ?? '').replace(/"version":\d+/, '"version":999');
    writeFileSync(path, `ShareTable backup list 1 ${createHash('sha256').update(changed).digest('hex')}\n${changed}`);
    expect((await restoreFrom(p.target, [''])).error?.message).toContain('newer version');
  });
  it('a folder without copies, and a number that is not there', async () => {
    expect((await restoreFrom(folder(), [])).error?.message).toContain('no backups');
    const { p } = await oneCopy(null);
    for (const answer of ['2', '0', '-1', 'x', '1.5']) expect((await restoreFrom(p.target, [answer])).error?.message, answer).toContain('no copy with this number');
  });
});

it.each([null, BACKUP_PASSWORD])('damaged or missing files are counted before anything is written, and the rest can come back without them (password: %s)', async (password) => {
  const { p, files, answers } = await oneCopy(password);
  const third = files[2];
  const [first = '', second = ''] = files.map((one) => p.stored().find((name) => stemIn(name) === stemOf(one)) ?? '');
  changeByte(join(p.root, 'files', first.slice(0, 2), first), 70 % statSync(join(p.root, 'files', first.slice(0, 2), first)).size);
  const no = await restoreFrom(p.target, [...answers, 'no']);
  expect(no.text).toContain('1 of 4 files are missing or damaged');
  expect(no.error?.message).toBe('Nothing was changed.');
  expect(nothingIn(no.data)).toBe(true);
  rmSync(join(p.root, 'files', second.slice(0, 2), second));
  const yes = await restoreFrom(p.target, [...answers, 'yes']);
  expect(yes.error).toBeNull();
  expect(yes.text).toContain('2 of 4 files');
  expect(readdirSync(join(yes.data, 'attachments'))).toEqual([(third ?? '').slice(12, 14)]);
});
it('several installations in one folder: all are listed, and each comes back as itself', async () => {
  const p = place();
  p.db.exec("UPDATE bases SET name = 'First'");
  await p.round();
  const other = place();
  other.db.exec("UPDATE bases SET name = 'Second'");
  await other.round({ installation: '00000000000000aa', folders: [{ id: 'x', path: p.target }], nowMs: p.clock.ms + 60_000 });
  const { DatabaseSync } = await import('node:sqlite');
  const nameIn = (data: string) => { const db = new DatabaseSync(join(data, 'sharetable.db'), { readOnly: true }); try { return db.prepare('SELECT name FROM bases').get()?.['name']; } finally { db.close(); } };
  const newest = await restoreFrom(p.target, ['1']);
  expect(newest.text).toContain('installation 00000000000000aa');
  expect(nameIn(newest.data)).toBe('Second');
  expect(nameIn((await restoreFrom(p.target, ['2'])).data)).toBe('First');
  // The folder of the installation itself can be named too, for example when only that was copied to a stick.
  expect(nameIn((await restoreFrom(p.root, [''])).data)).toBe('First');
});
it('a restore that a power cut has ended is not taken for a data folder', async () => {
  const data = folder();
  writeFileSync(join(data, 'restoring'), '');
  mkdirSync(join(data, 'attachments'));
  await expect(startIn(data)).rejects.toThrow('did not come to its end');
  expect(readdirSync(data).sort()).toEqual(['attachments', 'lock', 'restoring']);
});
it('a key from outside is only compared: with the wrong one nothing is written, with the right one the secrets open', async () => {
  const o = await original();
  await o.set({ folders: [o.target] });
  await o.take();
  const [right, wrong] = [join(folder(), 'key'), join(folder(), 'key')];
  writeFileSync(right, `${o.running.parts.accounts.encryptionKey.toString('base64')}\n`);
  writeFileSync(wrong, `${Buffer.alloc(32, 7).toString('base64')}\n`);
  // Without a password the copy has no key, so nobody can say that it is the wrong one. Its secrets are lost then.
  expect((await restoreFrom(o.target, [''], { key: { keyFile: wrong } })).text).toContain('API_KEY (Work)');
  const back = await restoreFrom(o.target, [''], { key: { keyFile: right } });
  expect(back.text).not.toContain('API_KEY');
  expect(existsSync(join(back.data, 'encryption.key'))).toBe(false);
  o.clock.ms += 60_000;
  await o.set({ password: BACKUP_PASSWORD });
  await o.take();
  const refused = await restoreFrom(o.target, ['1', BACKUP_PASSWORD], { key: { keyFile: wrong } });
  expect(refused.error?.message).toContain('is not the one of this backup');
  expect(nothingIn(refused.data)).toBe(true);
});
