import { createHmac } from 'node:crypto';
import { sameText } from './secrets.ts';

const STEP_SECONDS = 30;
const DIGITS = 6;
/** Steps before and after the current one, for clocks that are a little off. */
const TOLERANCE = 1;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const stepAt = (now: Date): number => Math.floor(now.getTime() / 1000 / STEP_SECONDS);
export const latestStep = (now: Date): number => stepAt(now) + TOLERANCE;

/** RFC 6238 on top of RFC 4226. The parameters after `step` are only different in the test vectors. */
export function totpCode(secret: Buffer, step: number, digits = DIGITS, algorithm: 'sha1' | 'sha256' | 'sha512' = 'sha1'): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac(algorithm, secret).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}

/** The step the code belongs to, or null. The caller has to store it, so the code works once. */
export function matchingStep(secret: Buffer, code: string, now: Date): number | null {
  const current = stepAt(now);
  let found: number | null = null;
  for (let step = current - TOLERANCE; step <= latestStep(now); step += 1) if (sameText(totpCode(secret, step), code)) found = step;
  return found;
}

export function base32(bytes: Buffer): string {
  let [bits, value, out] = [0, 0, ''];
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { bits -= 5; out += BASE32[(value >> bits) & 31]; }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + BASE32[(value << (5 - bits)) & 31] : out;
}

/** Goes into the QR code. SHA-1 is what every authenticator app understands, and inside an HMAC it is still safe. */
export const totpLink = (secretText: string, email: string): string =>
  `otpauth://totp/ShareTable:${encodeURIComponent(email)}?secret=${secretText}&issuer=ShareTable&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
