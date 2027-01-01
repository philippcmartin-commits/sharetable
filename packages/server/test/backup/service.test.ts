import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BackupsAnswer } from '@toastable/shared';
import { BACKUP_THREAD } from '../../src/app/program.ts';
import { runRound } from '../../src/backup/run.ts';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN } from '../app/client.ts';
import { MINUTE, office } from '../mail/office.ts';
import type { StartOptions } from '../../src/app/start.ts';
import { DAY, INSTALLATION, contentOf, folder, place } from './shelves.ts';

const HOUR = 60 * MINUTE;
const GOOD_PASSWORD = 'Invented words, 17 of them';
const PROGRAM = join(import.meta.dirname, '../../../..');

/** Ada has a folder for backups, and time only passes when a test says so. */
async function site(more: { start?: Partial<StartOptions>; at?: string } = {}) {
  // Not the disk of whoever runs the tests: a full one would bring a warning of its own.
  const o = await office({ ...more, start: { freeBytes: () => 1e12, ...more.start } });
  const target = folder();
  const { ada, must, running } = o;
  const read = (): Promise<BackupsAnswer> => must(ada, 'GET', '/backups');
  return {
    ...o, target, read,
    set: async (change: object): Promise<BackupsAnswer> => { await must(ada, 'POST', '/session/confirm', { password: PASSWORD }); return must(ada, 'PATCH', '/backups', change); },
    tryTo: async (change: object) => { await must(ada, 'POST', '/session/confirm', { password: PASSWORD }); return ada.send('PATCH', '/backups', change); },
    round: () => running.parts.backups.round(),
    /** The state of the only folder. */
    async one() { const [first] = (await read()).folders; if (!first) throw new Error('No folder'); return first; },
    async later(ms: number) { o.pass(ms); await must(ada, 'POST', '/session', { email: ADMIN.email, password: ADMIN.password }); },
    warnings: async () => (await must(ada, 'GET', '/me/inbox')).warnings as { kind: string; path: string | null; unread: boolean; id: string }[],
  };
}

describe('when', () => {
  it('the first copy comes right away, then one each day at the chosen hour, and a missed one is made up', async () => {
    const s = await site({ at: '2026-12-14T10:00:00.000Z' });
    await s.round();
    expect((await s.set({ folders: [s.target], hour: 3 })).folders).toMatchObject([{ lastGood: null, copies: 0, problem: null }]);
    await s.round();
    expect((await s.one()).lastGood?.at).toBe('2026-12-14T10:00:00.000Z');
    await s.later(16 * HOUR);
    await s.round();
    expect((await s.one()).copies).toBe(1);
    await s.later(HOUR + MINUTE);
    await s.round();
    await s.round();
    expect(await s.one()).toMatchObject({ copies: 2, lastGood: { at: '2026-12-15T03:01:00.000Z' } });
    // The computer was off for two nights.
    await s.later(2 * DAY + 5 * HOUR);
    await s.round();
    await s.round();
    expect((await s.one()).copies).toBe(3);
  });
  it('only as many stay as were asked for', async () => {
    const s = await site();
    await s.set({ folders: [s.target], keep: 2 });
    for (let day = 0; day < 4; day++) { await s.round(); await s.later(DAY); }
    expect((await s.one()).copies).toBe(2);
  });
  it('a new password means a new copy, without waiting for the night', async () => {
    const s = await site();
    await s.set({ folders: [s.target] });
    await s.round();
    s.pass(MINUTE);
    await s.set({ password: GOOD_PASSWORD });
    await s.round();
    expect(await s.one()).toMatchObject({ copies: 2, lastGood: { encrypted: true } });
  });
});

describe('a folder that is out', () => {
  it('is said and tried again; the others go on, and when it is back it gets its copy', async () => {
    const s = await site();
    const stick = join(folder(), 'stick');
    mkdirSync(stick);
    await s.set({ folders: [s.target, stick] });
    renameSync(stick, `${stick}-out`);
    await s.round();
    expect((await s.read()).folders).toMatchObject([{ copies: 1, problem: null }, { copies: 0, freeBytes: null, problem: { reason: 'folderMissing', since: '2026-12-25T10:00:00.000Z' } }]);
    expect(existsSync(stick)).toBe(false);
    renameSync(`${stick}-out`, stick);
    s.pass(MINUTE);
    await s.round();
    expect((await s.read()).folders[1]?.copies).toBe(0);
    s.pass(5 * MINUTE);
    await s.round();
    expect((await s.read()).folders).toMatchObject([{ copies: 1 }, { copies: 1, problem: null }]);
    // It can stay in the settings while it is out.
    renameSync(stick, `${stick}-out`);
    expect((await s.set({ folders: [stick, s.target] })).folders.map(({ path }) => path)).toEqual([stick, s.target]);
  });
});

describe('which folders may be chosen', () => {
  it('only a real one outside of the data and the program, and the answer says nothing about what is in it', async () => {
    const s = await site();
    const file = join(s.target, 'Topsecret.txt');
    writeFileSync(file, 'x');
    const wrong: [string, RegExp][] = [
      ['\\\\server\\share', /drive letter/], ['//server/share', /drive letter/], ['\\\\?\\C:\\Windows', /drive letter/], ['\\\\.\\C:\\', /drive letter/], ['backups', /whole path/], ['./x', /whole path/], ['', /./],
      [join(s.target, 'nowhere'), /no such folder/], [file, /no such folder/], [s.folder, /outside/], [join(s.folder, 'logs'), /outside/], [s.folder.toUpperCase(), process.platform === 'linux' ? /no such/ : /outside/],
      [join(s.target, '..', s.folder.split(/[\\/]/).at(-1) ?? '', 'logs'), /outside/], [PROGRAM, /outside/], [join(PROGRAM, 'packages'), /outside/],
    ];
    for (const [path, words] of wrong) {
      const reply = await s.tryTo({ folders: [path] });
      expect(reply.code, path).toBe(path === '' ? 'invalidRequest' : 'invalidValue');
      expect(reply.body.error.message, path).toMatch(words);
      expect(JSON.stringify(reply.body)).not.toContain('Topsecret');
    }
    expect((await s.tryTo({ folders: [s.target, s.target] })).body.error.message).toMatch(/twice/);
    expect((await s.read()).folders).toEqual([]);
    const good = await s.set({ folders: [s.target] });
    expect(JSON.stringify(good)).not.toContain('Topsecret');
    expect(readdirSync(s.target)).toEqual(['Topsecret.txt']);
  });
  it('a link to a folder counts as the folder it leads to', async () => {
    const s = await site();
    const { symlinkSync } = await import('node:fs');
    const [toData, toTarget] = [join(folder(), 'link'), join(folder(), 'link')];
    symlinkSync(s.folder, toData, 'junction');
    symlinkSync(s.target, toTarget, 'junction');
    expect((await s.tryTo({ folders: [toData] })).body.error.message).toMatch(/outside/);
    expect((await s.tryTo({ folders: [s.target, toTarget] })).body.error.message).toMatch(/twice/);
    // Chosen as a good one, and led somewhere else afterwards.
    await s.set({ folders: [toTarget] });
    rmSync(toTarget);
    symlinkSync(s.folder, toTarget, 'junction');
    await s.round();
    expect((await s.one()).problem?.reason).toBe('insideData');
    expect(readdirSync(s.folder).filter((name) => name.startsWith('toastable-'))).toEqual([]);
  });
});

it('the password is in no answer, log, audit entry or file, and a weak one is refused', async () => {
  const s = await site();
  expect((await s.tryTo({ password: 'short' })).code).toBe('invalidRequest');
  expect((await s.tryTo({ password: 'password1234' })).status).not.toBe(200);
  expect((await s.read()).hasPassword).toBe(false);
  const answers = [JSON.stringify(await s.set({ folders: [s.target], password: GOOD_PASSWORD }))];
  await s.round();
  answers.push(JSON.stringify(await s.read()), JSON.stringify((await s.must(s.ada, 'GET', '/audit')).entries));
  expect(answers[2]).toContain('updateBackups');
  // Something that fails, so that there is something in the log.
  rmSync(s.target, { recursive: true });
  writeFileSync(s.target, '');
  await s.later(DAY);
  await s.round();
  expect((await s.one()).problem).not.toBeNull();
  const key = s.running.parts.accounts.encryptionKey;
  await s.running.stop();
  const files = (root: string): string => readdirSync(root, { recursive: true }).map((name) => join(root, String(name))).filter((path) => statSync(path).isFile()).map((path) => readFileSync(path, 'latin1')).join('\n');
  for (const text of [...answers, files(s.folder).replace(readFileSync(join(s.folder, 'encryption.key'), 'latin1'), '')]) {
    expect(text).not.toContain(GOOD_PASSWORD);
    for (const form of ['base64', 'base64url', 'hex', 'latin1'] as const) expect(text).not.toContain(key.toString(form));
  }
});

describe('warnings', () => {
  it('three days without a good copy: in the inbox of whoever manages the settings, once, and gone with the next good copy', async () => {
    const s = await site();
    await s.round();
    expect(await s.warnings()).toEqual([]);
    await s.later(3 * DAY + MINUTE);
    await s.round();
    expect(await s.warnings()).toMatchObject([{ kind: 'noCopy', path: null, unread: true }]);
    expect((await s.must(s.ada, 'GET', '/me/inbox/count')).unread).toBe(1);
    await s.must(s.ben, 'POST', '/session', { email: 'ben@example.com', password: PASSWORD });
    expect((await s.must(s.ben, 'GET', '/me/inbox')).warnings).toEqual([]);
    await s.must(s.ada, 'POST', '/me/inbox/read', { warnings: ['noCopy'] });
    await s.later(DAY);
    await s.round();
    expect(await s.warnings()).toMatchObject([{ kind: 'noCopy', unread: false }]);
    expect((await s.must(s.ada, 'GET', '/me/inbox/count')).unread).toBe(0);
    await s.set({ folders: [s.target] });
    await s.round();
    expect(await s.warnings()).toEqual([]);
  });
  it('whoever loses the right to manage the settings sees none any more, at once', async () => {
    const s = await site();
    const grant = { principal: { type: 'user', id: s.benId }, permission: 'settings.manage' };
    await s.must(s.ada, 'POST', '/session/confirm', { password: PASSWORD });
    await s.must(s.ada, 'PUT', '/installation-permissions', grant);
    await s.later(3 * DAY + MINUTE);
    await s.round();
    await s.must(s.ben, 'POST', '/session', { email: 'ben@example.com', password: PASSWORD });
    expect((await s.must(s.ben, 'GET', '/me/inbox')).warnings).toHaveLength(1);
    const { permissions: grants } = await s.must(s.ada, 'GET', '/installation-permissions');
    const { id } = grants.find((one: { principal: { id: string }; permission: string }) => one.principal.id === s.benId && one.permission === 'settings.manage');
    await s.must(s.ada, 'DELETE', `/installation-permissions/${id}`);
    // Losing it ended the session.
    await s.must(s.ben, 'POST', '/session', { email: 'ben@example.com', password: PASSWORD });
    expect((await s.must(s.ben, 'GET', '/me/inbox')).warnings).toEqual([]);
    expect(await s.warnings()).toHaveLength(1);
  });
  it('one of two folders is behind: it is named', async () => {
    const s = await site();
    const stick = join(folder(), 'stick');
    mkdirSync(stick);
    await s.set({ folders: [s.target, stick] });
    await s.round();
    rmSync(stick, { recursive: true });
    for (let day = 0; day < 4; day++) { await s.later(DAY); await s.round(); }
    expect(await s.warnings()).toMatchObject([{ kind: 'folderBehind', path: stick }]);
    expect((await s.read()).warnings).toMatchObject([{ kind: 'folderBehind', path: stick }]);
  });
  it('below 5 GB, until there are more than 6 again', async () => {
    let free = 5.1e9;
    const s = await site({ start: { freeBytes: () => free } });
    const kinds = async (): Promise<string[]> => { await s.round(); return (await s.warnings()).map(({ kind }) => kind); };
    expect(await kinds()).toEqual([]);
    free = 4.9e9;
    expect(await kinds()).toEqual(['lowSpace']);
    free = 5.5e9;
    expect(await kinds()).toEqual(['lowSpace']);
    free = 6.1e9;
    expect(await kinds()).toEqual([]);
  });
  it('by email once, also to those who chose one a day, and not to those who chose none; without the path', async () => {
    const s = await site();
    await s.turnOn();
    await s.must(s.ada, 'PATCH', '/me/notifications', { email: 'daily' });
    await s.later(3 * DAY + MINUTE);
    for (let turn = 0; turn < 3; turn++) { await s.round(); await s.running.parts.post.round(); s.pass(MINUTE); }
    const mails = () => s.fake.taken.filter((mail) => JSON.stringify(mail).includes('no good backup'));
    expect(mails()).toHaveLength(1);
    expect(JSON.stringify(mails())).not.toContain(s.folder);
    // Gone and back again is news.
    await s.set({ folders: [s.target] });
    await s.round();
    rmSync(s.target, { recursive: true });
    await s.must(s.ada, 'PATCH', '/me/notifications', { email: 'off' });
    await s.later(4 * DAY);
    await s.round();
    await s.running.parts.post.round();
    expect((await s.warnings()).map(({ kind }) => kind)).toEqual(['noCopy']);
    expect(mails()).toHaveLength(1);
  });
});

it('in a restored copy no mail goes out, and afterwards none about what came before', async () => {
  const s = await site();
  const { db } = s.running.parts.store;
  await s.turnOn();
  await s.choose({ email: 'atOnce' });
  // As restoring leaves it.
  db.exec("UPDATE installation SET restored_at = '2026-12-25T09:59:00.000Z', copy_from = '2026-12-25T09:00:00.000Z'");
  const mail = async (): Promise<number> => { s.pass(MINUTE); await s.running.parts.post.round(); s.pass(20 * MINUTE); await s.running.parts.post.round(); return s.fake.taken.length; };
  await s.say(`@[${s.benId}] look`);
  expect(await mail()).toBe(0);
  await s.must(s.ada, 'POST', '/session/confirm', { password: PASSWORD });
  await s.must(s.ada, 'POST', '/backups/end-restore-pause');
  expect(await mail()).toBe(0);
  await s.say(`@[${s.benId}] look again`);
  expect(await mail()).toBe(1);
});
it('nobody can be told of it twice at once, files are not cleaned up meanwhile, and stopping the server ends it in good order', async () => {
  const s = await site();
  for (let at = 0; at < 60; at++) { const name = `${String(at).padStart(2, '0')}`.repeat(32); mkdirSync(join(s.folder, 'attachments', name.slice(0, 2)), { recursive: true }); writeFileSync(join(s.folder, 'attachments', name.slice(0, 2), name), Buffer.alloc(300_000, at)); }
  expect((await s.ada.send('POST', '/backups/take')).code).toBe('conflict');
  await s.set({ folders: [s.target] });
  expect((await s.must(s.ada, 'POST', '/backups/take')).running).toMatchObject({ doneBytes: 0 });
  expect((await s.ada.send('POST', '/backups/take')).code).toBe('alreadyRunning');
  let cleaned = 0;
  await s.running.parts.backups.cleaning(async () => { cleaned++; });
  expect(cleaned).toBe(0);
  const began = performance.now();
  await s.running.stop();
  expect(performance.now() - began).toBeLessThan(8000);
  expect(existsSync(join(s.folder, 'backups/work'))).toBe(false);
  const names = Object.keys(contentOf(s.target)).filter((name) => /^toastable-[^/]+\/copies\//.test(name));
  expect(names.filter((name) => !name.includes('.part'))).toEqual([]);
});
it('a cleanup that is going on is waited for', async () => {
  const s = await site();
  await s.set({ folders: [s.target] });
  let end = (): void => {};
  const cleaning = s.running.parts.backups.cleaning(() => new Promise<void>((resolve) => { end = resolve; }));
  const round = s.round();
  await new Promise((resolve) => { setTimeout(resolve, 300); });
  expect(readdirSync(s.target)).toEqual([]);
  end();
  await Promise.all([cleaning, round]);
  expect((await s.one()).copies).toBe(1);
});
it('a thread that breaks is an error and not a wait without end', async () => {
  const p = place();
  const heard = { onProgress: () => {}, onSnapshotTaken: () => {} };
  const job = { data: p.data, installation: INSTALLATION, folders: null as never, set: null, keys: new Map(), keep: 1, nowMs: p.clock.ms };
  await expect(runRound(job, BACKUP_THREAD, heard).over).rejects.toThrow();
});
