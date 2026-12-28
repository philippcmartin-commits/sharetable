import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';

/**
 * AES-256-GCM. `purpose` is not secret but must be the same when decrypting, for example "totp:usr...".
 * So an encrypted value copied to another user's row does not open.
 */
export function encrypt(key: Buffer, purpose: string, text: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(purpose));
  const content = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [VERSION, ...[nonce, cipher.getAuthTag(), content].map((part) => part.toString('base64url'))].join('.');
}

/** Throws if the key, the purpose or a single bit is different. */
export function decrypt(key: Buffer, purpose: string, stored: string): string {
  const [version, nonce, tag, content] = stored.split('.');
  if (version !== VERSION || !nonce || !tag || content === undefined) throw new Error('Encrypted value has an unknown form');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(content, 'base64url')), decipher.final()]).toString('utf8');
}
