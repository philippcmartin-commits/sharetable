import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

type SecretKind = 'session' | 'device' | 'browser' | 'invite' | 'reset' | 'setup' | 'token' | 'form' | 'view';
const START = 'toastable_';
/** Finds every secret made here in a text, so it can be taken out. */
export const SECRET_PATTERN = /(?:toastable|sharetable)_[a-z]+_[\w-]+/g;

/** 256 random bits. The start says what it is, so a leaked one is recognised by people and scanners. */
export const newSecret = (kind: SecretKind): string => `${START}${kind}_${randomBytes(32).toString('base64url')}`;

/** Fast hashing is enough, because nobody can guess 256 random bits. Passwords go through passwordHash.ts. */
export const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('base64url');

/**
 * The CSRF token of a session. Follows from the secret, so nothing has to be stored and the app can ask for it again after a reload.
 * Another website can neither read the cookie nor the answer that holds the token.
 */
export const csrfTokenOf = (sessionSecret: string): string => createHmac('sha256', sessionSecret).update('csrf').digest('base64url');
export const csrfMatches = (sessionSecret: string, token: string): boolean => sameText(csrfTokenOf(sessionSecret), token);

/** Takes the same time wherever the first difference is. */
export function sameText(a: string, b: string): boolean {
  const [left, right] = [a, b].map((text) => createHash('sha256').update(text).digest()) as [Buffer, Buffer];
  return timingSafeEqual(left, right);
}
