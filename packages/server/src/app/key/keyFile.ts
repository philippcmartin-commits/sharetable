import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, linkSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { KeyProblem } from './protection.ts';
import type { KeyProtection } from './protection.ts';
import { windowsProtection } from './windows.ts';

export interface KeyOptions {
  /** null: the file is only guarded by its rights, as on Mac and Linux. Left out: what fits this system. */ protection?: KeyProtection | null;
  /** A file outside of the data folder that holds the key as Base64, for example a Docker secret. Who can read it is up to whoever names it. */ keyFile?: string;
}
const BYTES = 32;
const usualProtection = process.platform === 'win32' ? windowsProtection : null;

/**
 * The key that encrypts secrets, the mail password and authenticator codes. Made only for a folder without a database: with a new one, everything encrypted
 * would be lost. So the key is made before the database, and a database without its key means that the file got lost.
 */
export function keyOf(folder: string, hasDatabase: boolean, { protection = usualProtection, keyFile }: KeyOptions): Buffer {
  const file = join(folder, 'encryption.key');
  try {
    if (keyFile !== undefined) return keyOutside(keyFile);
    // Left behind if the computer went off while it was written. Nothing is encrypted with it.
    rmSync(`${file}.part`, { force: true });
    if (existsSync(file)) return keyIn(file, protection);
    if (hasDatabase) throw new KeyProblem('It is missing. Restore it from a backup.');
    const key = randomBytes(BYTES);
    write(`${file}.part`, stored(key, protection));
    renameSync(`${file}.part`, file);
    return key;
  } catch (error) {
    throw error instanceof KeyProblem ? new Error(`The key in ${keyFile ?? file} can't be used. ${error.message} Nothing was changed.`) : error;
  }
}

/** For a restored copy: with its key closed anew for this computer, or a new one if it has none. A key outside is only compared, because it isn't ours to change. */
export const keyForRestore = ({ protection = usualProtection, keyFile }: KeyOptions): { choose(fromCopy: Buffer | null): Buffer; store(folder: string, key: Buffer): void } => ({
  choose(fromCopy) {
    if (keyFile === undefined) return fromCopy ?? randomBytes(BYTES);
    const own = keyOutside(keyFile);
    if (fromCopy && !fromCopy.equals(own)) throw new Error(`The key in ${keyFile} is not the one of this backup. Name the file with the right key in SHARETABLE_KEY_FILE, or start without it: then the key comes from the backup.`);
    return own;
  },
  store(folder, key) { if (keyFile === undefined) write(join(folder, 'encryption.key'), stored(key, protection)); },
});

const stored = (key: Buffer, protection: KeyProtection | null): string => (protection ? `${protection.mark}:${protection.protect(key).toString('base64')}` : key.toString('base64'));
/** null: not a key as plain text. */
function plainKey(text: string): Buffer | null {
  const key = Buffer.from(text, 'base64');
  return key.length === BYTES && key.toString('base64') === text ? key : null;
}

function keyIn(file: string, protection: KeyProtection | null): Buffer {
  const text = readFileSync(file, 'utf8').trim();
  const [, mark, closed] = /^([a-z]+):(\S+)$/.exec(text) ?? [];
  if (mark !== undefined && closed !== undefined) {
    if (mark !== protection?.mark) throw new KeyProblem('It was protected by Windows on another system and only opens there. The key has to come from a backup.');
    const key = protection.open(Buffer.from(closed, 'base64'));
    if (key.length !== BYTES) throw new KeyProblem('It is damaged. Restore it from a backup.');
    forgetOld(`${file}.old`);
    return key;
  }
  const key = plainKey(text);
  if (!key) throw new KeyProblem('It is damaged. Restore it from a backup.');
  if (protection) replace(file, stored(key, protection));
  else needPrivate(statSync(file).mode, process.platform);
  return key;
}
function keyOutside(file: string): Buffer {
  let text: string;
  try { text = readFileSync(file, 'utf8').trim(); } catch { throw new KeyProblem('SHARETABLE_KEY_FILE names it, but there is no such file or it can’t be read.'); }
  const key = plainKey(text);
  if (!key) throw new KeyProblem(`SHARETABLE_KEY_FILE names it, but it does not have ${BYTES} random bytes as Base64 in it. For a new installation “openssl rand -base64 ${BYTES}” makes them.`);
  return key;
}
/** Windows has other rights than these, and there the key is protected in another way. */
export function needPrivate(mode: number, system: NodeJS.Platform): void {
  if (system !== 'win32' && (mode & 0o077) !== 0) throw new KeyProblem('Other accounts of this computer can read it. Take that right away with “chmod 600”, and start again.');
}

function write(path: string, text: string): void {
  const handle = openSync(path, 'w', 0o600);
  try { writeSync(handle, text); fsyncSync(handle); } finally { closeSync(handle); }
}
/**
 * At every moment there is a whole file under the usual name, the old or the new one, whenever the computer goes off. The old one keeps a second name
 * until it is overwritten, because a file that is only replaced can stay readable on the disk.
 */
function replace(file: string, text: string): void {
  const old = `${file}.old`;
  write(`${file}.part`, text);
  rmSync(old, { force: true });
  // Some disks, such as USB sticks, know no second names. Then the old one is only replaced.
  try { linkSync(file, old); } catch { /* See above. */ }
  renameSync(`${file}.part`, file);
  forgetOld(old);
}
/** Only call it when the file under the usual name is another one already. */
function forgetOld(old: string): void {
  if (!existsSync(old)) return;
  write(old, '0'.repeat(statSync(old).size));
  rmSync(old);
}
