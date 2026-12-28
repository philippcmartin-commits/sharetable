/**
 * Not a test. Backs up and restores 200,000 records and 1 GB of files while ten people write: node packages/server/test/backup/measure.ts
 * Needs 4 GB of free space for a few minutes, and gives all of it back, also when it fails.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { start } from '../../src/app/start.ts';
import { restore } from '../../src/app/restore.ts';

const [RECORDS, FILES, FILE_BYTES, PEOPLE] = [200_000, 500, 2_000_000, 10];
const PREFIX = 'sharetable-measure-backup-';
const PASSWORD = 'quiet-Lantern-orbit-58';
const BACKUP_PASSWORD = 'Invented words, 17 of them';
interface Writers { url: string; cookie: string; csrf: string; path: string; field: string; ids: string[] }

/** The ten people, in a thread of their own, so that only the server is measured. */
async function write({ url, cookie, csrf, path, field, ids }: Writers): Promise<void> {
  let [waits, isOver]: [number[], boolean] = [[], false];
  parentPort?.on('message', (message: 'tell' | 'end') => {
    if (message === 'end') isOver = true;
    waits.sort((a, b) => a - b);
    parentPort?.postMessage({ count: waits.length, p50: waits[Math.floor(waits.length / 2)], p99: waits[Math.floor(waits.length * 0.99)], max: waits.at(-1) });
    waits = [];
  });
  await Promise.all(ids.map(async (id) => {
    for (let count = 0; !isOver; count++) {
      const began = performance.now();
      const answer = await fetch(`${url}/api/v1${path}`, { method: 'PATCH', headers: { origin: url, cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ records: [{ id, fields: { [field]: `Text ${count}` } }] }) });
      const text = await answer.text();
      // All ten are one person for the server, which allows only so many requests in a minute.
      if (answer.status !== 200 && answer.status !== 429) throw new Error(text);
      if (answer.status === 200) waits.push(performance.now() - began);
      // About four saves a second each, which is more than anybody types.
      await new Promise((resolve) => { setTimeout(resolve, answer.status === 200 ? 250 : 2000); });
    }
  }));
}

async function measure(root: string): Promise<void> {
  const [data, target] = [join(root, 'data'), join(root, 'target')];
  mkdirSync(target);
  const running = await start({ data, port: 0, key: { protection: null } });
  try {
    let [cookie, csrf] = ['', ''];
    const send = async (method: string, path: string, body?: unknown): Promise<any> => {
      const answer = await fetch(`${running.url}/api/v1${path}`, { method, headers: { origin: running.url, cookie, 'x-csrf-token': csrf, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const text = await answer.text();
      if (answer.status !== 200) throw new Error(`${method} ${path}: ${text}`);
      cookie = answer.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ') || cookie;
      const parsed = text ? JSON.parse(text) : undefined;
      csrf = parsed?.csrfToken ?? csrf;
      return parsed;
    };
    await send('POST', '/setup', { code: running.setupCode, email: 'ada@example.com', name: 'Ada', password: PASSWORD });
    const { id: workspace } = await send('POST', '/workspaces', { name: 'Studio' });
    const { id: base } = await send('POST', `/workspaces/${workspace}/bases`, { name: 'Work', timeZone: 'UTC' });
    const { id: table, fieldIds } = await send('POST', `/bases/${base}/tables`, { name: 'Tasks', fields: Array.from({ length: 6 }, (_, index) => ({ name: `Field ${index}`, type: 'text', options: {} })) });
    const { db } = running.parts.store;
    const add = db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, '{}', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')");
    const id = (index: number): string => `rec${String(index).padStart(14, '0')}`;
    db.exec('BEGIN');
    for (let index = 1; index <= RECORDS; index++) add.run(id(index), table, index, JSON.stringify(Object.fromEntries(fieldIds.map((field: string) => [field, `Invented text ${index} ${'and more of it '.repeat(4)}`]))));
    db.prepare('UPDATE tables SET next_number = ? WHERE id = ?').run(RECORDS + 1, table);
    db.exec('COMMIT');
    for (let index = 0; index < FILES; index++) {
      const name = randomBytes(32).toString('hex');
      mkdirSync(join(data, 'attachments', name.slice(0, 2)), { recursive: true });
      writeFileSync(join(data, 'attachments', name.slice(0, 2), name), randomBytes(FILE_BYTES));
    }
    const path = `/bases/${base}/tables/${table}/records`;
    await send('PATCH', path, { records: [{ id: id(1), fields: { [fieldIds[0]]: 'warm' } }] });
    await send('PATCH', '/backups', { folders: [target], password: BACKUP_PASSWORD });

    const people = new Worker(new URL(import.meta.url), { workerData: { url: running.url, cookie, csrf, path, field: fieldIds[0], ids: Array.from({ length: PEOPLE }, (_, index) => id(index + 1)) } satisfies Writers });
    const told = (message: 'tell' | 'end') => new Promise((resolve) => { people.once('message', resolve); people.postMessage(message); });
    // Without the ten the numbers mean nothing. The folder goes with the process, see below.
    people.once('error', (error) => { console.error(error); process.exit(1); });
    let most = 0;
    const look = setInterval(() => { most = Math.max(most, process.memoryUsage().rss); }, 50);
    const phase = async (name: string, work: () => Promise<unknown>): Promise<void> => {
      await told('tell');
      most = process.memoryUsage().rss;
      const [before, began] = [most, performance.now()];
      await work();
      console.log(`${name}: ${((performance.now() - began) / 1000).toFixed(1)} s, memory ${(before / 1e6).toFixed(0)} MB, at most ${(most / 1e6).toFixed(0)} MB, waits in ms ${JSON.stringify(await told('tell'))}`);
    };
    try {
      await phase('only writing', () => new Promise((resolve) => { setTimeout(resolve, 10_000); }));
      const { backups } = running.parts;
      await phase('first copy, with a password', () => backups.round());
      await send('PATCH', '/backups', { hour: 4 });
      await phase('second copy', async () => {
        await send('POST', '/backups/take');
        while ((await send('GET', '/backups')).running) await new Promise((resolve) => { setTimeout(resolve, 100); });
      });
      const { folders } = await send('GET', '/backups');
      console.log(JSON.stringify(folders));
      await told('end');
    } finally { clearInterval(look); await people.terminate(); }
  } finally { await running.stop(); }
  let most = 0;
  const watch = setInterval(() => { most = Math.max(most, process.memoryUsage().rss); }, 50);
  const began = performance.now();
  const answers = ['1', BACKUP_PASSWORD];
  const next = async (): Promise<string> => answers.shift() ?? '';
  await restore({ from: target, data: join(root, 'restored'), key: { protection: null }, nowMs: Date.now(), screen: { say: (line) => { most = Math.max(most, process.memoryUsage().rss); if (line.startsWith('Everything')) console.log(`checked after ${((performance.now() - began) / 1000).toFixed(1)} s`); }, ask: next, askHidden: next } });
  clearInterval(watch);
  console.log(`restored: ${((performance.now() - began) / 1000).toFixed(1)} s, memory at most ${(most / 1e6).toFixed(0)} MB`);
}

if (isMainThread) {
  const { bavail, bsize } = statfsSync(tmpdir());
  if (bavail * bsize < 6e9) throw new Error('Too little free space for this');
  // One that was killed could not clean up.
  for (const name of readdirSync(tmpdir())) if (name.startsWith(PREFIX)) rmSync(join(tmpdir(), name), { recursive: true, force: true });
  const root = mkdtempSync(join(tmpdir(), PREFIX));
  const clean = (): void => { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); };
  process.once('exit', clean);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => { process.exit(1); });
  try { await measure(root); } finally { clean(); }
} else await write(workerData as Writers);
