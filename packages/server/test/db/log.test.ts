import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { moveLogInThread } from '../../src/db/log.ts';
import { inTransaction, inTransactionWithoutTraces, openDatabase, openReader } from '../../src/db/open.ts';
import type { Database } from '../../src/db/open.ts';

const THREAD = fileURLToPath(new URL('../../src/db/logThread.ts', import.meta.url));
let [folder, file]: [string, string] = ['', ''];
let db: Database;
let mover: { stop(): Promise<void> } | undefined;
const errors: unknown[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'sharetable-log-'));
  file = join(folder, 'one.db');
  db = openDatabase(file);
  db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT)');
  errors.length = 0;
});
afterEach(async () => { await mover?.stop(); mover = undefined; if (db.isOpen) db.close(); rmSync(folder, { recursive: true, force: true }); });
const begin = (thread = THREAD): void => { mover = moveLogInThread(db, thread, (error) => { errors.push(error); }); };
const write = (text: string, count = 1): void => { inTransaction(db, () => { for (let at = 0; at < count; at += 1) db.prepare('INSERT INTO notes (text) VALUES (?)').run(text); }); };
const setting = (): unknown => Object.values(db.prepare('PRAGMA wal_autocheckpoint').get() ?? {})[0];

it('what was saved is in the database soon, without anybody asking', async () => {
  begin();
  write('a green lantern');
  await expect.poll(() => readFileSync(file).includes('a green lantern'), { timeout: 10_000 }).toBe(true);
  await mover?.stop();
  expect(errors).toEqual([]);
  // The thread has let go of the file, so closing leaves only the database.
  db.close();
  expect(existsSync(`${file}-wal`)).toBe(false);
});
it('the log stays small while somebody writes without a pause', async () => {
  begin();
  let longest = 0;
  // 120 MB in all.
  for (let round = 0; round < 1200; round += 1) {
    write('x'.repeat(1000), 100);
    longest = Math.max(longest, statSync(`${file}-wal`).size);
    await new Promise((resolve) => { setTimeout(resolve, 2); });
  }
  // Without the thread it would be 4 MB, and at 80 MB the next one who saves has to do it all.
  expect(longest).toBeLessThan(70_000_000);
}, 60_000);
it.each([['somebody writes', true], ['nobody writes any more', false]])('a secret that was replaced while a copy reads goes from the log once the copy is done, if %s', async (_when, writes) => {
  begin();
  write('the old secret');
  const reader = openReader(db);
  inTransactionWithoutTraces(db, () => { db.prepare('UPDATE notes SET text = ?').run('the new one'); });
  const both = (): string => readFileSync(file, 'latin1') + readFileSync(`${file}-wal`, 'latin1');
  // Long enough that the thread has been there in vain.
  await new Promise((resolve) => { setTimeout(resolve, 2500); });
  expect(both()).toContain('the old secret');
  reader.close();
  if (writes) write('something else');
  await expect.poll(() => both().includes('the old secret'), { timeout: 10_000 }).toBe(false);
});
it('what a program that broke off left in the log goes when the next one starts', async () => {
  write('an old secret');
  inTransaction(db, () => { db.prepare('UPDATE notes SET text = ?').run('a new one'); });
  expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
  begin();
  await expect.poll(() => statSync(`${file}-wal`).size, { timeout: 10_000 }).toBe(0);
  expect(db.prepare('SELECT text FROM notes').all()).toEqual([{ text: 'a new one' }]);
});
it('without the thread SQLite does it by itself, as before', async () => {
  const broken = join(folder, 'broken.mjs');
  writeFileSync(broken, 'throw new Error("no thread");');
  begin(broken);
  expect(setting()).toBe(20_000);
  await expect.poll(() => errors.length, { timeout: 10_000 }).toBe(1);
  expect(setting()).toBe(1000);
  write('still works');
  await mover?.stop();
});
