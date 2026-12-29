import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from 'node:crypto';
import { backupKeySchema } from '@toastable/shared';

/** OWASP's first choice for scrypt: 128 MB for each try, about a third of a second. It runs in a thread of its own. */
const COST = { N: 2 ** 17, r: 8, p: 1 };
const KEY = 32;
const CIPHER = 'aes-256-gcm';

/** What the password opens. */
interface Keys { /** For the lists and files of all copies with this password. */ setKey: Buffer; /** The key of the installation, see `packages/server/src/app/key`. */ installationKey: Buffer }
export class WrongPassword extends Error { constructor() { super('This password does not open these copies'); } }
export class DamagedKeyFile extends Error { constructor() { super('The file with the key is damaged'); } }

const derive = (password: string, salt: Buffer, { N, r, p }: typeof COST): Promise<Buffer> => new Promise((resolve, reject) => {
  scrypt(Buffer.from(password.normalize('NFKC'), 'utf8'), salt, KEY, { N, r, p, maxmem: 256 * N * r }, (error, key) => { if (error) reject(error); else resolve(key); });
});
/** Everything but the password, so nobody can put a weaker cost or another set into the file. The name in it is that of the program before 0.6.0: with another one, no older key file would open. */
const about = (set: string, { N, r, p }: typeof COST): Buffer => Buffer.from(JSON.stringify(['ShareTable backup key', 1, set, N, r, p]));
const sumOf = (parts: readonly unknown[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** A new set: its name, the key for its lists, and the file that lies in each of its copies. The password is needed only here and for restoring. */
export async function newKeyFile(password: string, installationKey: Buffer, cost: typeof COST = COST): Promise<{ set: string; setKey: Buffer; keyFile: string }> {
  const [set, setKey, salt, nonce] = [randomBytes(8).toString('hex'), randomBytes(KEY), randomBytes(16), randomBytes(12)];
  const cipher = createCipheriv(CIPHER, await derive(password, salt, cost), nonce, { authTagLength: 16 });
  cipher.setAAD(about(set, cost));
  const closed = Buffer.concat([cipher.update(setKey), cipher.update(installationKey), cipher.final(), cipher.getAuthTag()]);
  const { N, r, p } = cost;
  const [saltText, nonceText, closedText] = [salt, nonce, closed].map((one) => one.toString('base64url'));
  const sum = sumOf([1, set, 'scrypt', N, r, p, saltText, nonceText, closedText]);
  const keyFile = `${JSON.stringify({ format: 1, set, kdf: 'scrypt', N, r, p, salt: saltText, nonce: nonceText, closed: closedText, sum })}\n`;
  // Opened once more from the finished text: a file that can't be opened would only be noticed on the worst day.
  const again = await openKeyFile(keyFile, password);
  if (!again.setKey.equals(setKey) || !again.installationKey.equals(installationKey)) throw new Error('The key could not be closed with this password');
  return { set, setKey, keyFile };
}

/** Which set a key file belongs to, and what it needs besides the password. Throws `DamagedKeyFile` if anything has changed. */
export function readKeyFile(text: string): { set: string; cost: typeof COST; salt: Buffer; nonce: Buffer; closed: Buffer } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new DamagedKeyFile(); }
  const parsed = backupKeySchema.safeParse(raw);
  if (!parsed.success) throw new DamagedKeyFile();
  const { format, set, kdf, N, r, p, sum, ...rest } = parsed.data;
  const [salt, nonce, closed] = [rest.salt, rest.nonce, rest.closed].map((one) => Buffer.from(one, 'base64url')) as [Buffer, Buffer, Buffer];
  if (sum !== sumOf([format, set, kdf, N, r, p, rest.salt, rest.nonce, rest.closed]) || salt.length !== 16 || nonce.length !== 12 || closed.length !== 2 * KEY + 16) throw new DamagedKeyFile();
  return { set, cost: { N, r, p }, salt, nonce, closed };
}
/** The work is the same for a wrong password and a right one. */
export async function openKeyFile(text: string, password: string): Promise<Keys> {
  const { set, cost, salt, nonce, closed } = readKeyFile(text);
  const decipher = createDecipheriv(CIPHER, await derive(password, salt, cost), nonce, { authTagLength: 16 });
  decipher.setAAD(about(set, cost));
  decipher.setAuthTag(closed.subarray(2 * KEY));
  try {
    const both = Buffer.concat([decipher.update(closed.subarray(0, 2 * KEY)), decipher.final()]);
    return { setKey: both.subarray(0, KEY), installationKey: both.subarray(KEY) };
  } catch { throw new WrongPassword(); }
}
