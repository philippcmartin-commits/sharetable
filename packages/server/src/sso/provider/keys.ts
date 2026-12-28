import { createPublicKey } from 'node:crypto';
import type { KeyObject, webcrypto } from 'node:crypto';
import { ProviderProblem } from './problem.ts';

/** Only ways in which nobody but the provider can sign. With a shared key (HS256) everybody who has the client secret could, and `none` is no signature at all. */
const ALGORITHMS = ['RS256', 'PS256', 'ES256', 'EdDSA'] as const;
export type Algorithm = (typeof ALGORITHMS)[number];
export const isAlgorithm = (value: unknown): value is Algorithm => (ALGORITHMS as readonly unknown[]).includes(value);

const KINDS: Record<Algorithm, { kty: string; crv?: string; parts: readonly string[] }> = {
  RS256: { kty: 'RSA', parts: ['n', 'e'] }, PS256: { kty: 'RSA', parts: ['n', 'e'] }, ES256: { kty: 'EC', crv: 'P-256', parts: ['x', 'y'] }, EdDSA: { kty: 'OKP', crv: 'Ed25519', parts: ['x'] },
};
const [LEAST_RSA_BITS, MOST_RSA_BITS] = [2048, 8192];
const MOST_KEYS = 100;

export type KeySet = readonly Record<string, unknown>[];
export function readKeys(status: number, value: Record<string, unknown>): KeySet {
  const { keys } = value;
  if (status !== 200 || !Array.isArray(keys) || keys.length > MOST_KEYS) throw new ProviderProblem('answer');
  return keys.filter((key): key is Record<string, unknown> => typeof key === 'object' && key !== null && !Array.isArray(key));
}

/** The one key that may have signed. null: there is none, or it isn't clear which. `kid`: how the token calls it. */
export function keyFor(keys: KeySet, algorithm: Algorithm, kid: string | null): KeyObject | null {
  const fitting = keys.filter((key) => (kid === null || key['kid'] === kid) && fits(key, algorithm));
  const [only] = fitting;
  return only && fitting.length === 1 ? opened(only, algorithm) : null;
}
function fits(key: Record<string, unknown>, algorithm: Algorithm): boolean {
  const { kty, crv } = KINDS[algorithm];
  return key['kty'] === kty && (crv === undefined || key['crv'] === crv) && (key['use'] === undefined || key['use'] === 'sig')
    && (key['key_ops'] === undefined || (Array.isArray(key['key_ops']) && key['key_ops'].includes('verify'))) && (key['alg'] === undefined || key['alg'] === algorithm);
}
/** Only the parts of a public key are looked at, whatever else stands there. */
function opened(key: Record<string, unknown>, algorithm: Algorithm): KeyObject | null {
  const { kty, crv, parts } = KINDS[algorithm];
  if (parts.some((part) => typeof key[part] !== 'string')) return null;
  const plain: webcrypto.JsonWebKey = { kty, ...(crv ? { crv } : {}), ...Object.fromEntries(parts.map((part) => [part, key[part]])) };
  try {
    const found = createPublicKey({ key: plain, format: 'jwk' });
    const { modulusLength = LEAST_RSA_BITS, publicExponent = 65_537n } = found.asymmetricKeyDetails ?? {};
    return modulusLength >= LEAST_RSA_BITS && modulusLength <= MOST_RSA_BITS && publicExponent >= 3n ? found : null;
  } catch { return null; }
}
