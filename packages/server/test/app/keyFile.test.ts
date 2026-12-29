import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keyOf, needPrivate } from '../../src/app/key/keyFile.ts';
import type { KeyOptions } from '../../src/app/key/keyFile.ts';
import { KeyProblem } from '../../src/app/key/protection.ts';
import type { KeyProtection } from '../../src/app/key/protection.ts';
import { windowsProtection } from '../../src/app/key/windows.ts';
import { openDataFolder } from '../../src/app/dataFolder.ts';
import { dataFolder } from './client.ts';

const onWindows = process.platform === 'win32';
/** Turns the bytes around, and only opens for the same `account`. Counts how often it was asked. */
function pretend(account = 7): KeyProtection & { asked: string[] } {
  const asked: string[] = [];
  return {
    mark: 'dpapi', asked,
    protect(key) { asked.push('protect'); return Buffer.from([account, ...key.toReversed()]); },
    open(stored) { asked.push('open'); if (stored[0] !== account) throw new KeyProblem('Not this account.'); return Buffer.from(stored.subarray(1).toReversed()); },
  };
}
const fileIn = (folder: string) => join(folder, 'encryption.key');
const text = (folder: string) => readFileSync(fileIn(folder), 'utf8');
/** A folder with a key from before there was protection. */
function older() {
  const [folder, key] = [dataFolder(), randomBytes(32)];
  writeFileSync(fileIn(folder), `${key.toString('base64')}\n`);
  return { folder, key };
}
/** Opens and closes; what it says if that fails. */
function opening(folder: string, options: KeyOptions): string {
  try { openDataFolder(folder, options).close(); return ''; } catch (error) { return error instanceof Error ? error.message : 'no error'; }
}

it('a new key is stored closed, opens again, and is asked for once per start', () => {
  const [folder, protection] = [dataFolder(), pretend()];
  const key = keyOf(folder, false, { protection });
  expect(key).toHaveLength(32);
  expect(text(folder)).toMatch(/^dpapi:[\w+/=]+$/);
  expect(text(folder)).not.toContain(key.toString('base64').slice(0, 20));
  expect(keyOf(folder, true, { protection })).toEqual(key);
  expect(protection.asked).toEqual(['protect', 'open']);
  expect(readdirSync(folder)).toEqual(['encryption.key']);
});

it('one from before is closed at the next start, and no other file with it stays', () => {
  const [{ folder, key }, protection] = [older(), pretend()];
  expect(keyOf(folder, true, { protection })).toEqual(key);
  expect(text(folder)).toMatch(/^dpapi:/);
  expect(keyOf(folder, true, { protection })).toEqual(key);
  expect(protection.asked).toEqual(['protect', 'open']);
  expect(readdirSync(folder)).toEqual(['encryption.key']);
});

it('whenever the computer goes off while that happens, the next start has the key', () => {
  const protection = pretend();
  // While the new file was written: half of it is there.
  const early = older();
  writeFileSync(`${fileIn(early.folder)}.part`, 'dpapi:AAAA');
  expect(keyOf(early.folder, true, { protection })).toEqual(early.key);
  // Before and after the new one took the name: the old one is still there under its second name.
  const middle = older();
  writeFileSync(`${fileIn(middle.folder)}.old`, text(middle.folder));
  expect(keyOf(middle.folder, true, { protection })).toEqual(middle.key);
  const late = older();
  keyOf(late.folder, true, { protection });
  writeFileSync(`${fileIn(late.folder)}.old`, late.key.toString('base64'));
  expect(keyOf(late.folder, true, { protection })).toEqual(late.key);
  for (const { folder } of [early, middle, late]) { expect(readdirSync(folder)).toEqual(['encryption.key']); expect(text(folder)).toMatch(/^dpapi:/); }
  // While the very first one was written, before there was a database.
  const fresh = dataFolder();
  writeFileSync(`${fileIn(fresh)}.part`, 'dpa');
  expect(keyOf(fresh, false, { protection })).toHaveLength(32);
  expect(readdirSync(fresh)).toEqual(['encryption.key']);
});

it('if it can not be closed, the old file stays as it was', () => {
  const { folder } = older();
  const before = text(folder);
  const broken: KeyProtection = { ...pretend(), protect() { throw new KeyProblem('It did not work.'); } };
  expect(() => keyOf(folder, true, { protection: broken })).toThrow(/It did not work\. Nothing was changed\./);
  expect(text(folder)).toBe(before);
  expect(readdirSync(folder)).toEqual(['encryption.key']);
});

it('with a database there is never a new key, and nothing changes when the old one can not be used', () => {
  const folder = dataFolder();
  openDataFolder(folder, { protection: pretend() }).close();
  const before = text(folder);
  const other = opening(folder, { protection: pretend(8) });
  expect(other).toMatch(/encryption\.key can't be used\. Not this account\. Nothing was changed\.$/);
  expect(opening(folder, { protection: null })).toMatch(/protected by Windows on another system/);
  expect(text(folder)).toBe(before);
  for (const wrong of ['', 'dpapi:', 'dpapi:????', randomBytes(16).toString('base64'), `${randomBytes(32).toString('base64')}x`, 'other:AAAA']) {
    writeFileSync(fileIn(folder), wrong);
    expect(opening(folder, { protection: pretend() }), wrong).toMatch(/can't be used/);
    expect(text(folder)).toBe(wrong);
  }
  writeFileSync(fileIn(folder), before);
  expect(opening(folder, { protection: pretend() })).toBe('');
});

it('a key that belongs to another database is noticed, and the right one works afterwards', () => {
  const [folder, side] = [dataFolder(), dataFolder()];
  openDataFolder(folder, { protection: null }).close();
  const right = text(folder);
  const wrong = randomBytes(32).toString('base64');
  writeFileSync(fileIn(folder), wrong);
  expect(opening(folder, { protection: null })).toMatch(/does not belong to this database/);
  const keyFile = join(side, 'key');
  writeFileSync(keyFile, wrong);
  const message = opening(folder, { keyFile });
  expect(message).toMatch(/does not belong to this database/);
  expect(message).not.toContain(wrong.slice(0, 10));
  writeFileSync(fileIn(folder), right);
  expect(opening(folder, { protection: null })).toBe('');
});

it('TOASTABLE_KEY_FILE: only read, and nothing about the key is in the data folder', () => {
  const [folder, side, protection] = [dataFolder(), dataFolder(), pretend()];
  const [keyFile, key] = [join(side, 'key'), randomBytes(32)];
  expect(opening(folder, { keyFile, protection })).toMatch(/no such file/);
  for (const wrong of ['', 'secret-word', randomBytes(31).toString('base64')]) {
    writeFileSync(keyFile, wrong);
    const message = opening(folder, { keyFile, protection });
    expect(message).toMatch(/32 random bytes/);
    if (wrong) expect(message).not.toContain(wrong);
  }
  expect(readdirSync(folder).filter((name) => name !== 'lock')).toEqual([]);
  writeFileSync(keyFile, `${key.toString('base64')}\n`);
  expect(keyOf(folder, false, { keyFile, protection })).toEqual(key);
  expect(opening(folder, { keyFile, protection })).toBe('');
  expect([existsSync(fileIn(folder)), protection.asked]).toEqual([false, []]);
  expect(readFileSync(keyFile, 'utf8')).toBe(`${key.toString('base64')}\n`);
  // Without it, the database has no key.
  expect(opening(folder, { protection })).toMatch(/It is missing/);
});

it('on Mac and Linux only the account of the server may read the file', () => {
  for (const mode of [0o600, 0o400, 0o100600]) expect(() => needPrivate(mode, 'linux')).not.toThrow();
  for (const mode of [0o644, 0o640, 0o604, 0o620, 0o100666]) expect(() => needPrivate(mode, 'darwin'), mode.toString(8)).toThrow(/chmod 600/);
  expect(() => needPrivate(0o666, 'win32')).not.toThrow();
});
it.skipIf(onWindows)('and the file is made like that (Windows has no such rights)', () => {
  const folder = dataFolder();
  keyOf(folder, false, { protection: null });
  expect(statSync(fileIn(folder)).mode & 0o777).toBe(0o600);
});

// Each step starts PowerShell. A busy computer of GitHub needs half a minute for one start.
describe.skipIf(!onWindows)('Windows itself (skipped on systems without DPAPI)', { timeout: 180_000 }, () => {
  it('closes the key for this account, opens it again, and refuses what was changed', () => {
    const key = randomBytes(32);
    const closed = windowsProtection.protect(key);
    expect(closed.includes(key)).toBe(false);
    expect(windowsProtection.open(closed).equals(key)).toBe(true);
    closed[100]! ^= 1;
    expect(() => windowsProtection.open(closed)).toThrow(/only for the account and on the computer/);
  });
  it('is what a data folder uses if nobody says otherwise', () => {
    const { folder, key } = older();
    const opened = openDataFolder(folder);
    opened.close();
    expect(opened.encryptionKey).toEqual(key);
    expect(text(folder)).toMatch(/^dpapi:/);
  });
});
