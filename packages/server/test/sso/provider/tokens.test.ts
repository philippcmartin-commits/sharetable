import { describe, expect, it } from 'vitest';
import { newKey, publicPart, signed } from '../invented.ts';
import type { SignedWith } from '../invented.ts';
import { EVE, problemOf, talk } from './talk.ts';

type Data = Record<string, unknown>;
describe('an ID token', () => {
  it('that is right says who it is', async () => {
    const { whoIs } = await talk();
    expect(await whoIs({ ...EVE, authTime: 1_798_192_800 })).toEqual({ subject: 'eve-1', email: 'eve@example.com', emailVerified: true, name: 'Eve', authTime: 1_798_192_800_000 });
  });
  it('of Microsoft Entra says in its own way that an address is confirmed', async () => {
    const { whoIs } = await talk();
    const said = async (xms_edov: unknown) => (await whoIs({ sub: 'eve-1', email: 'eve@example.com', xms_edov } as typeof EVE)).emailVerified;
    expect([await said(true), await said(false), await said('true'), await said(1), await said(undefined)]).toEqual([true, false, false, false, false]);
  });
  it.each(['RS256', 'PS256', 'ES256', 'EdDSA'] as const)('may be signed with %s', async (alg) => {
    const { other, whoIs } = await talk();
    other.key = newKey(alg);
    expect((await whoIs()).subject).toBe('eve-1');
  });

  const second = (ms: number): number => Math.floor(ms / 1000);
  const lies: [string, string, (claims: Data, now: number) => Data][] = [
    ['another issuer', 'token: issuer', (c) => ({ ...c, iss: 'https://evil.example' })],
    ['its own issuer with a slash more', 'token: issuer', (c) => ({ ...c, iss: `${String(c['iss'])}/` })],
    ['no issuer', 'token: issuer', ({ iss: _, ...c }) => c],
    ['another audience', 'token: audience', (c) => ({ ...c, aud: 'someone-else' })],
    ['a list of other audiences', 'token: audience', (c) => ({ ...c, aud: ['someone-else', 'sharetable-test-2'] })],
    ['no audience', 'token: audience', ({ aud: _, ...c }) => c],
    ['two audiences and nobody named', 'token: party', (c) => ({ ...c, aud: ['sharetable-test', 'someone-else'] })],
    ['two audiences and the other one named', 'token: party', (c) => ({ ...c, aud: ['sharetable-test', 'someone-else'], azp: 'someone-else' })],
    ['us as the audience, made for another', 'token: party', (c) => ({ ...c, azp: 'someone-else' })],
    ['an end that is this second', 'token: expired', (c, now) => ({ ...c, exp: second(now) })],
    ['no end', 'token: expired', ({ exp: _, ...c }) => c],
    ['an end as text', 'token: expired', (c) => ({ ...c, exp: String(c['exp']) })],
    ['a beginning long ago', 'token: issuedAt', (c, now) => ({ ...c, iat: second(now) - 61 })],
    ['a beginning in the future', 'token: issuedAt', (c, now) => ({ ...c, iat: second(now) + 61 })],
    ['no beginning', 'token: issuedAt', ({ iat: _, ...c }) => c],
    ['that it is not valid yet', 'token: notYet', (c, now) => ({ ...c, nbf: second(now) + 61 })],
    ['another nonce', 'token: nonce', (c) => ({ ...c, nonce: 'nonce-2' })],
    ['no nonce', 'token: nonce', ({ nonce: _, ...c }) => c],
    ['nobody', 'token: subject', ({ sub: _, ...c }) => c],
    ['an empty name for a person', 'token: subject', (c) => ({ ...c, sub: '' })],
    ['a number for a person', 'token: subject', (c) => ({ ...c, sub: 7 })],
  ];
  it.each(lies)('with %s is refused', async (_, problem, lie) => {
    const { other, whoIs, now } = await talk();
    other.lies.claims = (claims) => lie(claims, now());
    expect(await problemOf(whoIs)).toBe(problem);
  });
  it('for several is accepted if it says that we asked', async () => {
    const { other, whoIs } = await talk();
    other.lies.claims = (c) => ({ ...c, aud: ['someone-else', 'sharetable-test'], azp: 'sharetable-test' });
    expect((await whoIs()).subject).toBe('eve-1');
  });

  it('counts an address as confirmed only with a real `true`', async () => {
    const { whoIs } = await talk();
    for (const lie of ['true', 1, 'yes', null, undefined, false]) expect((await whoIs({ ...EVE, email_verified: lie })).emailVerified).toBe(false);
    expect((await whoIs({ ...EVE, email: ['eve@example.com'] })).email).toBe(null);
  });
  it('that names a time to come for signing in names none', async () => {
    const { whoIs, now } = await talk();
    expect((await whoIs({ ...EVE, authTime: second(now()) + 3600 })).authTime).toBe(null);
  });
});

describe('the signature', () => {
  it('has to be there, and from a key of the provider', async () => {
    const { other, whoIs } = await talk();
    const strange = newKey('ES256', other.key.kid);
    const attacks: [string, (token: string) => unknown][] = [
      ['token: signature', (token) => signed(...taken(token), strange)],
      ['token: signature', (token) => `${token.split('.').slice(0, 2).join('.')}.`],
      ['token: signature', (token) => { const [head = '', , end = ''] = token.split('.'); return `${head}.${Buffer.from(JSON.stringify({ ...taken(token)[1], sub: 'ada-1' })).toString('base64url')}.${end}`; }],
      ['token: algorithm', (token) => signed({ ...taken(token)[0], alg: 'none' }, taken(token)[1], strange, 'none')],
      ['token: algorithm', (token) => signed({ ...taken(token)[0], alg: 'None' }, taken(token)[1], strange, 'none')],
      ['token: algorithm', (token) => signed({ ...taken(token)[0], alg: 'HS256' }, taken(token)[1], strange, 'HS256')],
      ['token: algorithm', (token) => signed({ alg: 'HS256' }, taken(token)[1], strange, 'HS256', String(other.key.publicKey.export({ type: 'spki', format: 'pem' })))],
      ['token: algorithm', (token) => { const { alg: _, ...head } = taken(token)[0]; return signed(head, taken(token)[1], other.key); }],
      // The key that the token brings along is that of the attacker.
      ['token: signature', (token) => signed({ ...taken(token)[0], jwk: publicPart(strange) }, taken(token)[1], strange)],
      ['token: form', (token) => signed({ ...taken(token)[0], crit: ['exp'] }, taken(token)[1], other.key)],
      ['token: form', (token) => signed({ ...taken(token)[0], typ: 'at+jwt' }, taken(token)[1], other.key)],
      ['token: form', (token) => `${token}.${token}`],
      ['token: form', (token) => ` ${token}`],
      ['token: form', (token) => signed(taken(token)[0], { ...taken(token)[1], more: 'a'.repeat(60_000) }, other.key)],
      ['token: form', () => undefined],
      ['token: form', () => 'e30.e30'],
    ];
    for (const [problem, attack] of attacks) {
      other.lies.token = attack;
      expect(await problemOf(whoIs), String(attack)).toBe(problem);
    }
  });
  it('made with SHA-1 or a short key counts for nothing', async () => {
    const { other, whoIs, wait } = await talk();
    other.key = newKey('RS256');
    other.lies.token = (token) => signed(taken(token)[0], taken(token)[1], other.key, 'RS1');
    expect(await problemOf(whoIs)).toBe('token: signature');
    other.lies = {};
    other.key = newKey('RS256', 'short', 1024);
    wait(3_600_000);
    expect(await problemOf(whoIs)).toBe('token: key');
  });
  it('is not taken from a key for something else', async () => {
    const odd: Data[] = [{ use: 'enc' }, { key_ops: ['encrypt'] }, { alg: 'RS256' }, { kid: 'another' }, { crv: 'P-384' }, { x: 7 }, { x: 'AAAA' }];
    for (const change of odd) {
      const { other, whoIs } = await talk();
      other.lies.keys = () => ({ keys: [{ ...publicPart(other.key), ...change }] });
      expect(await problemOf(whoIs), JSON.stringify(change)).toBe('token: key');
    }
  });
  it('without a name needs a single key that fits', async () => {
    const { other, whoIs, wait } = await talk();
    other.lies.header = ({ kid: _, ...head }) => head;
    expect((await whoIs()).subject).toBe('eve-1');
    other.lies.keys = () => ({ keys: [publicPart(newKey('ES256')), publicPart(other.key)] });
    wait(3_600_000);
    expect(await problemOf(whoIs)).toBe('token: key');
  });
});
const taken = (token: string): [Data, Data] => token.split('.').slice(0, 2).map((part) => JSON.parse(Buffer.from(part, 'base64url').toString()) as Data) as [Data, Data];
export type { SignedWith };
