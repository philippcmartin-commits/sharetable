import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Screen } from '../../src/app/screen.ts';
import { readRelease } from '../../src/updates/signed.ts';
import { root } from '../../../../tools/files.ts';
import { signedRelease } from '../../../../tools/build/signRelease.ts';
import { copyKey, createKey, openKey, restoreKey } from '../../../../tools/build/signingKey.ts';

const folders: string[] = [];
const folder = (): string => { const made = mkdtempSync(join(tmpdir(), 'toastable-app-')); folders.push(made); return made; };
afterEach(() => { for (const one of folders.splice(0)) rmSync(one, { recursive: true, force: true }); });
/** In place of Windows: turns every bit, which is enough to see that it was asked. */
const turned = { protect: (key: Buffer) => Buffer.from(key.map((one) => one ^ 255)), open: (stored: Buffer) => Buffer.from(stored.map((one) => one ^ 255)) };
const typing = (...answers: string[]): Screen => ({ say: () => {}, ask: () => Promise.reject(new Error('Not asked')), askHidden: () => Promise.resolve(answers.shift() ?? '') });
const PASSWORD = 'an invented password';

it('makes a key once, outside of the repository, and signs with it', () => {
  const file = join(folder(), 'keys', 'key.json');
  const made = createKey(file, turned);
  expect(readRelease(signedRelease('1.0.0', [], openKey(file, turned).sign), [made]).version).toBe('1.0.0');
  const before = readFileSync(file, 'utf8');
  expect(() => createKey(file, turned)).toThrow('never replaced');
  expect(readFileSync(file, 'utf8')).toBe(before);
  expect(() => createKey(join(root, 'key.json'), turned)).toThrow('Not inside the repository');
  // Another account would get other bytes back.
  expect(() => openKey(file, { ...turned, open: (stored) => stored })).toThrow('damaged');
});
it('has a second copy behind a password, which brings the same key back', async () => {
  const [here, there] = [folder(), folder()];
  const [file, copy] = [join(here, 'key.json'), join(here, 'copy.json')];
  const made = createKey(file, turned);
  await expect(copyKey(file, copy, typing('short', 'short'), turned)).rejects.toThrow('at least 12');
  await expect(copyKey(file, copy, typing(PASSWORD, 'another password'), turned)).rejects.toThrow('not the same');
  await copyKey(file, copy, typing(PASSWORD, PASSWORD), turned);
  await expect(copyKey(file, copy, typing(PASSWORD, PASSWORD), turned)).rejects.toThrow('there already');
  const secret = turned.open(Buffer.from((JSON.parse(readFileSync(file, 'utf8')) as { key: string }).key, 'base64'));
  for (const form of ['base64', 'base64url', 'hex'] as const) expect(readFileSync(copy, 'utf8')).not.toContain(secret.toString(form));

  await expect(restoreKey(copy, join(there, 'key.json'), typing('a wrong password'), turned)).rejects.toThrow('does not open');
  expect(await restoreKey(copy, join(there, 'key.json'), typing(PASSWORD), turned)).toBe(made);
  expect(readRelease(signedRelease('1.0.0', [], openKey(join(there, 'key.json'), turned).sign), [made]).version).toBe('1.0.0');
  const other = { ...JSON.parse(readFileSync(copy, 'utf8')) as object, public: 'A'.repeat(43) };
  writeFileSync(copy, JSON.stringify(other));
  await expect(restoreKey(copy, join(there, 'other.json'), typing(PASSWORD), turned)).rejects.toThrow('damaged');
}, 30_000);
