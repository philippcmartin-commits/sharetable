import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NotSigned, keysIn, readRelease, toSign } from '../../src/updates/signed.ts';
import { signedRelease } from '../../../../tools/build/signRelease.ts';

const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { key: String(publicKey.export({ format: 'jwk' })['x']), sign: (content: Buffer) => sign(null, toSign(content), privateKey).toString('base64url'), bare: (content: Buffer) => sign(null, content, privateKey).toString('base64url') };
};
const [ours, next, stranger] = [pair(), pair(), pair()];
const PACKS = [{ system: 'win32-x64', content: Buffer.from('one') }, { system: 'linux-x64', content: Buffer.from('other') }];
const good = signedRelease('1.2.3', PACKS, ours.sign);
/** With any content, signed rightly. */
const of = (inside: unknown, by = ours.sign): string => { const release = Buffer.from(JSON.stringify(inside)); return JSON.stringify({ release: release.toString('base64url'), signatures: [by(release)] }); };

describe('the signed file of a release', () => {
  it('says which packs there are', () => {
    const { version, packs } = readRelease(good, [ours.key]);
    expect([version, [...packs.keys()], packs.get('win32-x64')]).toEqual(['1.2.3', ['win32-x64', 'linux-x64'], { file: 'Toastable-1.2.3-win32-x64.pack', size: 3, sha256: '7692c3ad3540bb803c020b3aee66cd8887123234ea0c6e7143c0add73ff431ed' }]);
  });
  it('counts with any of several keys, so that a key can be changed', () => {
    expect(readRelease(good, [next.key, ours.key]).version).toBe('1.2.3');
    const both = { ...JSON.parse(good) as { release: string; signatures: string[] } };
    both.signatures.unshift(next.sign(Buffer.from(both.release, 'base64url')));
    expect(readRelease(JSON.stringify(both), [next.key]).version).toBe('1.2.3');
  });
  it('is worth nothing without the right signature', () => {
    const { release, signatures } = JSON.parse(good) as { release: string; signatures: string[] };
    const changed = Buffer.from(Buffer.from(release, 'base64url').toString().replace('1.2.3', '9.9.9')).toString('base64url');
    const tries = [
      [good, [stranger.key]], [good, []], ['', [ours.key]], ['null', [ours.key]], ['[]', [ours.key]], [JSON.stringify({ release: changed, signatures }), [ours.key]], [JSON.stringify({ release, signatures: [] }), [ours.key]],
      [JSON.stringify({ release, signatures: 'x' }), [ours.key]], [JSON.stringify({ release, signatures: ['', 'AAAA', null] }), [ours.key]],
      // Signed with the right key, but not as a release.
      [JSON.stringify({ release, signatures: [ours.bare(Buffer.from(release, 'base64url'))] }), [ours.key]],
    ] as const;
    for (const [text, keys] of tries) expect(() => readRelease(text, keys), text.slice(0, 60)).toThrow(NotSigned);
  });
  it('is refused if it holds anything unexpected, even with the right signature', () => {
    const pack = { file: 'Toastable-1.2.3-win32-x64.pack', size: 3, sha256: 'a'.repeat(64) };
    const packs = (one: unknown) => ({ format: 1, version: '1.2.3', packs: { 'win32-x64': one } });
    expect(readRelease(of(packs(pack)), [ours.key]).packs.size).toBe(1);
    const odd = [
      { ...packs(pack), format: 2 }, { ...packs(pack), version: '1.2.3-x' }, { ...packs(pack), version: '../1' }, { ...packs(pack), packs: null }, packs(null), packs({ ...pack, file: '../../evil' }), packs({ ...pack, file: 'Toastable-1.2.2-win32-x64.pack' }),
      packs({ ...pack, size: -1 }), packs({ ...pack, size: 1.5 }), packs({ ...pack, size: 1e12 }), packs({ ...pack, sha256: 'A'.repeat(64) }), packs({ ...pack, sha256: '' }), 'text', null,
    ];
    for (const one of odd) expect(() => readRelease(of(one), [ours.key]), JSON.stringify(one)).toThrow(NotSigned);
  });
  it('takes only whole keys out of a package.json', () => {
    expect(keysIn({ updateKeys: [ours.key, 'short', 7, `${ours.key}=`] })).toEqual([ours.key]);
    expect([keysIn({}), keysIn(null), keysIn({ updateKeys: ours.key })]).toEqual([[], [], []]);
  });
});
