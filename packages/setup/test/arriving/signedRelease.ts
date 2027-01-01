import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RELEASE_FILE, packName, toSign } from '../../../server/src/updates/signed.ts';
import { signedRelease } from '../../../../tools/build/signRelease.ts';
import { downloadsOf } from '../../src/arriving/arrive.ts';
import { packed } from '../../src/arriving/pack.ts';
import type { Place } from '../../src/place.ts';
import { release } from '../world.ts';
import type { Behaviour } from '../world.ts';

const pair = generateKeyPairSync('ed25519');
const KEY = String(pair.publicKey.export({ format: 'jwk' })['x']);
const SYSTEM = `${process.platform}-${process.arch}`;
const packs = new Map<string, Buffer>();

/** The installed version knows the key of these tests from now on. */
export function trust(place: Place, version = place.current ?? ''): void { withKey(place.version(version)); }
function withKey(folder: string): void {
  const file = join(folder, 'package.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as object, updateKeys: [KEY] }));
}
/** A pack is mostly Node, so each is made once. */
export function packOf(version: string, behaviour: Behaviour): Buffer {
  const name = `${version} ${behaviour}`;
  const known = packs.get(name);
  if (known) return known;
  const folder = release(version, behaviour);
  withKey(folder);
  const made = packed(folder, 1);
  packs.set(name, made);
  return made;
}
/** As if the server had downloaded it. `says`: the number in the signed file, if it isn't that of the pack. */
export function download(place: Place, version: string, pack: Buffer, { says = version, by = pair.privateKey, after = pack }: { says?: string; by?: typeof pair.privateKey; after?: Buffer } = {}): void {
  const folder = downloadsOf(place);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, RELEASE_FILE), signedRelease(says, [{ system: SYSTEM, content: pack }], (content) => sign(null, toSign(content), by).toString('base64url')));
  writeFileSync(join(folder, packName(says, SYSTEM)), after);
}
export const stranger = generateKeyPairSync('ed25519').privateKey;
