import { copyFileSync as cpAs, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it } from 'vitest';
import { openDataFolder } from '../../src/app/dataFolder.ts';
import { shelfIn } from '../../src/backup/shelf.ts';
import { SECRET_PATTERN } from '../../src/accounts/secrets.ts';

/* Until 0.6.0 the program was called ShareTable. What was saved by then stays readable. */
const folders: string[] = [];
const folder = (): string => { const made = mkdtempSync(join(tmpdir(), 'toastable-former-')); folders.push(made); return made; };
afterEach(() => { for (const one of folders.splice(0)) rmSync(one, { recursive: true, force: true }); });

it('takes over the tables under their former name, also with what still waits beside them', () => {
  const data = folder();
  openDataFolder(data).close();
  const [now, former] = [join(data, 'toastable.db'), join(data, 'sharetable.db')];
  // The second file is there as long as somebody has it open, as after a server that was cut off.
  const cutOff = new DatabaseSync(now);
  cutOff.exec('PRAGMA journal_mode = WAL; CREATE TABLE waits (word TEXT); INSERT INTO waits VALUES (\'kept\')');
  const copy = folder();
  for (const ending of ['', '-wal']) cpAs(join(data, `toastable.db${ending}`), join(copy, `sharetable.db${ending}`));
  cpAs(join(data, 'encryption.key'), join(copy, 'encryption.key'));
  cutOff.close();
  const opened = openDataFolder(copy);
  expect(opened.db.prepare('SELECT word FROM waits').get()).toEqual({ word: 'kept' });
  opened.close();
  expect([existsSync(join(copy, 'sharetable.db')), existsSync(join(copy, 'toastable.db'))]).toEqual([false, true]);
  // Tables with the new name are never replaced by older ones.
  renameSync(now, former);
  openDataFolder(folder()).close();
  expect(existsSync(former)).toBe(true);
});
it('goes on in the folder of backups that is there, and makes new ones with the new name', () => {
  const place = folder();
  const own = '0123456789abcdef';
  expect(shelfIn(place, own).root).toBe(join(place, `toastable-${own}`));
  mkdirSync(join(place, `sharetable-${own}`));
  expect(shelfIn(place, own).root).toBe(join(place, `sharetable-${own}`));
});
it('still finds secrets with the former name in a text', () => {
  expect('a sharetable_token_abc b toastable_token_abc'.replace(SECRET_PATTERN, 'x')).toBe('a x b x');
});
