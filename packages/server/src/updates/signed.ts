import { createHash, createPublicKey, verify } from 'node:crypto';
import { textAt } from '../moving/airtable/loose.ts';

/** Beside the packs in each release. */
export const RELEASE_FILE = 'Toastable-update.json';
/** In front of what is signed, so that a signature for something else never counts for a release. */
const PURPOSE = 'Toastable release, format 1\n'; // no text
/** More than any pack has. */
const MOST_BYTES = 400_000_000;

export interface Pack { file: string; size: number; sha256: string }
interface SignedRelease { version: string; /** By system, for example `win32-x64`. */ packs: ReadonlyMap<string, Pack> }
/** It isn't from whoever makes this program, or it isn't whole. */
export class NotSigned extends Error {}

export const packName = (version: string, system: string): string => `Toastable-${version}-${system}.pack`;
export const toSign = (content: Buffer): Buffer => Buffer.concat([Buffer.from(PURPOSE), content]);
export const sha256Of = (content: Buffer): string => createHash('sha256').update(content).digest('hex');

/** The public keys out of a `package.json`. None: then nothing is ever installed by a click. */
export function keysIn(manifest: unknown): string[] {
  const keys = (manifest as { updateKeys?: unknown } | null)?.updateKeys;
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key)) : [];
}
function isSignedBy(key: string, content: Buffer, signature: string): boolean {
  try { return verify(null, toSign(content), createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: key } }), Buffer.from(signature, 'base64url')); } catch { return false; }
}

/** What stands in the file of a release. Nothing of it is looked at before the signature is right. Throws `NotSigned`. */
export function readRelease(text: string, keys: readonly string[]): SignedRelease {
  const outside = parsed(text) as { release?: unknown; signatures?: unknown } | null;
  const content = Buffer.from(textAt(outside, 'release') ?? '', 'base64url');
  const signatures = Array.isArray(outside?.signatures) ? outside.signatures.filter((one): one is string => typeof one === 'string').slice(0, 10) : [];
  if (content.length === 0 || !signatures.some((signature) => keys.some((key) => isSignedBy(key, content, signature)))) throw new NotSigned('The release isn\'t signed with a key that this version knows'); // no text
  const inside = parsed(content.toString('utf8')) as { format?: unknown; version?: unknown; packs?: unknown } | null;
  const version = textAt(inside, 'version') ?? '';
  if (inside?.format !== 1 || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) || typeof inside.packs !== 'object' || inside.packs === null) throw new NotSigned('The release can\'t be read by this version'); // no text
  return { version, packs: new Map(Object.entries(inside.packs).map(([system, pack]) => [system, packFrom(pack, version, system)])) };
}
function packFrom(value: unknown, version: string, system: string): Pack {
  const { file, size, sha256 } = (value ?? {}) as Partial<Record<keyof Pack, unknown>>;
  const isSize = Number.isInteger(size) && (size as number) > 0 && (size as number) <= MOST_BYTES;
  if (file !== packName(version, system) || !isSize || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) throw new NotSigned('The release can\'t be read by this version'); // no text
  return { file, size: size as number, sha256 };
}
function parsed(text: string): unknown { try { return JSON.parse(text); } catch { return null; } }
