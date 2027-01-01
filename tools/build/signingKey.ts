import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { windowsProtection } from '../../packages/server/src/app/key/windows.ts';
import { terminal } from '../../packages/server/src/app/screen.ts';
import type { Screen } from '../../packages/server/src/app/screen.ts';
import { newKeyFile, openKeyFile } from '../../packages/server/src/backup/keyFile.ts';
import { toSign } from '../../packages/server/src/updates/signed.ts';
import { root } from '../files.ts';

/**
 * The key that releases are signed with (decision 040). It never belongs into the repository, into a build on other computers, or to a helper. On Windows only the account that
 * made it can use it; elsewhere only the rights of the file protect it. The copy for the worst day has a password that a person types.
 */
const HELP = `node tools/build/signingKey.ts <command>

  create            A new key, and its public half for "updateKeys" in package.json. Never in place of one that is there
  copy <file>       A second copy behind a password that you type. Keep it away from this computer
  restore <file>    The key out of such a copy, on a computer that has none`;
const SHORTEST_PASSWORD = 12;

interface Protection { protect(key: Buffer): Buffer; open(stored: Buffer): Buffer }
interface Kept { public: string; protection: 'dpapi' | 'file'; key: string }
const openly: Protection = { protect: (key) => key, open: (stored) => stored };
const isWindows = process.platform === 'win32';
/** Not in AppData: some programs see a folder of their own there. */
export const USUAL_KEY = join(homedir(), '.toastable-signing', 'key.json');

const textOf = (key: KeyObject, part: 'x' | 'd'): string => { const text = key.export({ format: 'jwk' })[part]; if (typeof text !== 'string') throw new Error('This is no key for signing'); return text; };
const publicOf = (key: KeyObject): string => textOf(createPublicKey(key), 'x');
/** PKCS 8 of an Ed25519 key is always this, and then its 32 bytes. */
const fromSeed = (seed: Buffer): KeyObject => createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });

export function createKey(file: string, protection: Protection = isWindows ? windowsProtection : openly, key: KeyObject = generateKeyPairSync('ed25519').privateKey): string {
  if (resolve(file).startsWith(resolve(root))) throw new Error('Not inside the repository, where it could be published');
  if (existsSync(file)) throw new Error(`${file} is there already. Without that key nobody can be updated by a click, so it is never replaced.`);
  const kept: Kept = { public: publicOf(key), protection: protection === openly ? 'file' : 'dpapi', key: protection.protect(Buffer.from(textOf(key, 'd'), 'base64url')).toString('base64') };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  if (!isWindows) chmodSync(file, 0o600);
  // Read once more: one that can't be used would be noticed by people who wait for a version.
  openKey(file, protection);
  return kept.public;
}
export function openKey(file: string, protection: Protection = isWindows ? windowsProtection : openly): { public: string; sign(content: Buffer): string } {
  const kept = JSON.parse(readFileSync(file, 'utf8')) as Kept;
  const key = fromSeed(protection.open(Buffer.from(kept.key, 'base64')));
  if (publicOf(key) !== kept.public) throw new Error(`${file} is damaged`);
  return { public: kept.public, sign: (content) => sign(null, toSign(content), key).toString('base64url') };
}
/** As with the key of an installation in its backups, so that the same tried code closes both. */
export async function copyKey(file: string, to: string, screen: Screen, protection: Protection = isWindows ? windowsProtection : openly): Promise<void> {
  if (existsSync(to)) throw new Error(`${to} is there already`);
  const kept = JSON.parse(readFileSync(file, 'utf8')) as Kept;
  const seed = protection.open(Buffer.from(kept.key, 'base64'));
  screen.say(`Choose a password of at least ${SHORTEST_PASSWORD} characters. Without it the copy is worth nothing, and nobody can find it out for you.`);
  const password = await screen.askHidden('Password:');
  if ([...password].length < SHORTEST_PASSWORD) throw new Error(`The password needs at least ${SHORTEST_PASSWORD} characters. Nothing was written.`);
  if (await screen.askHidden('The same once more:') !== password) throw new Error('The two are not the same. Nothing was written.');
  const { keyFile } = await newKeyFile(password, seed);
  writeFileSync(to, `${JSON.stringify({ for: 'Signing releases of Toastable', public: kept.public, copy: JSON.parse(keyFile) as unknown }, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
}
export async function restoreKey(from: string, file: string, screen: Screen, protection?: Protection): Promise<string> {
  const copy = JSON.parse(readFileSync(from, 'utf8')) as { public: string; copy: unknown };
  const { installationKey } = await openKeyFile(JSON.stringify(copy.copy), await screen.askHidden('Password of the copy:'));
  const key = fromSeed(installationKey);
  if (publicOf(key) !== copy.public) throw new Error(`${from} is damaged`);
  return createKey(file, protection, key);
}

if (import.meta.main) {
  const { positionals: [command, file], values } = parseArgs({ allowPositionals: true, options: { key: { type: 'string', default: USUAL_KEY } } });
  try {
    if (command === 'create') console.log(`The key is in ${values.key}. Its public half:\n${createKey(values.key)}`);
    else if (command === 'copy' && file) { await copyKey(values.key, resolve(file), terminal()); console.log(`The copy is in ${resolve(file)}. Put it somewhere else than this computer, and its password somewhere else than the copy.`); }
    else if (command === 'restore' && file) console.log(`The key is back. Its public half:\n${await restoreKey(resolve(file), values.key, terminal())}`);
    else { console.error(HELP); process.exitCode = 1; }
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
