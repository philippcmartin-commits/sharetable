import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppError } from '@sharetable/shared';

/** A new one at every start. Whoever is turning pages then begins again. */
const key = randomBytes(32);
const NONCE = 12;
const TAG = 16;

/**
 * An entry of a history: where the next page begins, or whose value is brought back. The number says how much happened in the whole installation, and even a count within the record would
 * include changes the reader can't see. So they get it sealed: they can hand it back, but not read it, change it or use it for another record.
 */
export function sealPlace(recordId: string, place: number): string {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(recordId));
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(place));
  return Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]).toString('base64url');
}
/** `path`: what the request calls it. */
export function openPlace(recordId: string, sealed: string, path = 'before'): number {
  const bytes = Buffer.from(sealed, 'base64url');
  try {
    if (bytes.length !== NONCE + 8 + TAG) throw new Error('Wrong length');
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, NONCE), { authTagLength: TAG }).setAAD(Buffer.from(recordId)).setAuthTag(bytes.subarray(-TAG));
    return Number(Buffer.concat([decipher.update(bytes.subarray(NONCE, -TAG)), decipher.final()]).readBigUInt64BE());
  } catch { throw new AppError('invalidRequest', 'This place in the history is unknown. Load the history again.', { path: [path] }); }
}
