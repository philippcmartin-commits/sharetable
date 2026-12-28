import { constants, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { sameText } from '../../accounts/secrets.ts';
import { isAlgorithm } from './keys.ts';
import type { Algorithm } from './keys.ts';
import { ProviderProblem } from './problem.ts';
import type { TokenCheck } from './problem.ts';

/** What the token has to say. Times in milliseconds. */
interface Expected { issuer: string; clientId: string; nonce: string; startedAt: number; now: number }
/** All that is kept of a token. `authTime`: when the person signed in at the provider, in milliseconds. */
export interface Claims { subject: string; email: string | null; /** Exactly `true`, and not a text that says so. */ emailVerified: boolean; name: string | null; authTime: number | null }

const MOST_LENGTH = 50_000;
/** Clocks of two computers are never quite the same. Only for "was made just now", never for how long something is valid. */
const CLOCK_MS = 60_000;
const refused = (check: TokenCheck): ProviderProblem => new ProviderProblem('token', check);

/** Checks an ID token (OpenID Connect Core 3.1.3.7). `keyOf` gives the key of the provider with this name. A key that the token itself brings along counts for nothing. */
export async function checkIdToken(token: unknown, expected: Expected, keyOf: (algorithm: Algorithm, kid: string | null) => Promise<KeyObject | null>): Promise<Claims> {
  const parts = typeof token === 'string' && token.length <= MOST_LENGTH ? token.split('.') : [];
  const [head, body, signature] = parts;
  if (parts.length !== 3 || head === undefined || body === undefined || signature === undefined || !parts.every((part) => /^[\w-]*$/.test(part))) throw refused('form');
  const header = objectIn(head);
  const { alg, kid, typ } = header;
  if (!isAlgorithm(alg)) throw refused('algorithm');
  // `crit`: something in here has to be understood, and we understand nothing beyond the usual. `typ`: another kind of token, signed with the same key.
  if ('crit' in header || (typ !== undefined && !(typeof typ === 'string' && /^(application\/)?jwt$/i.test(typ))) || (kid !== undefined && typeof kid !== 'string')) throw refused('form');
  const key = await keyOf(alg, kid ?? null);
  if (!key) throw refused('key');
  if (!isSigned(alg, key, Buffer.from(`${head}.${body}`), Buffer.from(signature, 'base64url'))) throw refused('signature');
  return checkClaims(objectIn(body), expected);
}

function objectIn(part: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(part, 'base64url')));
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* Said below. */ }
  throw refused('form');
}

function isSigned(algorithm: Algorithm, key: KeyObject, content: Buffer, signature: Buffer): boolean {
  if (algorithm === 'RS256') return verify('sha256', content, { key, padding: constants.RSA_PKCS1_PADDING }, signature);
  if (algorithm === 'PS256') return verify('sha256', content, { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_DIGEST }, signature);
  if (algorithm === 'ES256') return signature.length === 64 && verify('sha256', content, { key, dsaEncoding: 'ieee-p1363' }, signature);
  return verify(null, content, key, signature);
}

function checkClaims(claims: Record<string, unknown>, { issuer, clientId, nonce, startedAt, now }: Expected): Claims {
  const { iss, aud, azp, sub, email } = claims;
  if (iss !== issuer) throw refused('issuer');
  const audience: unknown[] = Array.isArray(aud) ? aud : [aud];
  if (!audience.includes(clientId)) throw refused('audience');
  // For several, or made for somebody else: then it has to say that we are the ones who asked.
  if ((audience.length > 1 || azp !== undefined) && azp !== clientId) throw refused('party');
  const [expires, issued, notBefore, authTime] = [timeOf(claims['exp']), timeOf(claims['iat']), timeOf(claims['nbf']), timeOf(claims['auth_time'])];
  if (expires === null || now >= expires) throw refused('expired');
  if (issued === null || issued > now + CLOCK_MS || issued < startedAt - CLOCK_MS) throw refused('issuedAt');
  if (claims['nbf'] !== undefined && (notBefore === null || notBefore > now + CLOCK_MS)) throw refused('notYet');
  if (typeof claims['nonce'] !== 'string' || !sameText(claims['nonce'], nonce)) throw refused('nonce');
  if (typeof sub !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(sub)) throw refused('subject');
  // `xms_edov` is how Microsoft Entra says it: the domain belongs to the organization of the account.
  return {
    subject: sub, email: typeof email === 'string' ? email : null, emailVerified: claims['email_verified'] === true || claims['xms_edov'] === true, name: typeof claims['name'] === 'string' ? claims['name'] : null,
    // A time to come would count as "after the question" for as long as one likes.
    authTime: authTime !== null && authTime <= now + CLOCK_MS ? authTime : null,
  };
}
const timeOf = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value * 1000 : null);
