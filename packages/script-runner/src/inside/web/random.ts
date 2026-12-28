import { host } from '../host.ts';
import { NamedError } from '../world/boundary.ts';
import { bytesOf } from '../world/kinds.ts';
import { fromBase64 } from './base64.ts';

/** Fetched in larger pieces, because each question to the process around makes this thread wait. */
const POOL = 4096;
let pool = new Uint8Array();
function random(bytes: number): Uint8Array {
  if (bytes > POOL) return fromBase64(host.random(bytes));
  if (pool.length < bytes) pool = fromBase64(host.random(POOL));
  const out = pool.slice(0, bytes);
  pool = pool.subarray(bytes);
  return out;
}
const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const crypto = {
  randomUUID(): string {
    const bytes = random(16);
    // Version 4, and the variant that all of them have.
    bytes[6] = ((bytes[6] ?? 0) & 0x0F) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3F) | 0x80;
    return [bytes.subarray(0, 4), bytes.subarray(4, 6), bytes.subarray(6, 8), bytes.subarray(8, 10), bytes.subarray(10)].map(hex).join('-');
  },
  getRandomValues(list: unknown): unknown {
    const bytes = ArrayBuffer.isView(list) ? bytesOf(list) : null;
    if (!bytes) throw new TypeError('crypto.getRandomValues needs a typed array, like new Uint8Array(16)');
    if (bytes.length > 65_536) throw new NamedError('QuotaExceededError', 'crypto.getRandomValues fills at most 65536 bytes at once');
    if (bytes.length > 0) bytes.set(random(bytes.length));
    return list;
  },
};
