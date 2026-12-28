import { X509Certificate } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { makeAuthority } from '../../../server/src/network/certificates.ts';
import { bits, integer, objectId, sequence, wrapped, yes } from '../../../server/src/network/der.ts';
import { judgeAuthority } from '../../src/join/authority.ts';
import { readAll, readOne } from '../../src/join/readDer.ts';
import { PRIVATE, extension, limit, madeByHand } from './world.ts';
import type { Wanted } from './world.ts';

const judge = (pem: string, own: string[] = [], now = new Date()) => judgeAuthority(new X509Certificate(pem), now, own);
const refused = (wanted: Wanted, own: string[] = []) => () => judge(madeByHand(wanted).certificate, own);
const names = PRIVATE.map((one) => limit(7, Buffer.from(one, 'hex')));

describe('an authority that may be installed', () => {
  it('is one that the server makes, whatever its computer is called', () => {
    expect(judge(makeAuthority(['studio-pc', 'studio-pc.local', 'localhost'], new Date()).certificate)).toEqual({ names: ['studio-pc', 'studio-pc.local', 'localhost'], name: expect.stringMatching(/^ShareTable on studio-pc \([0-9a-f]{6}\)$/) as string });
    expect(judge(makeAuthority(['studio.local', 'localhost'], new Date()).certificate).names).toEqual(['studio.local', 'localhost']);
  });
  it('can be made by the tool of these tests, so what follows is refused for its own reason', () => { expect(judge(madeByHand().certificate).names).toEqual(['studio-pc.local']); });
});

describe('an authority of somebody who wants more', () => {
  it.each<[string, Wanted, RegExp]>([
    ['has no limits', { limits: null }, /not limited/],
    ['has limits that a program may leave out', { isCritical: false }, /not limited/],
    ['limits only addresses, so every name is open', { names: [] }, /not limited/],
    ['limits only names, so every address is open', { addresses: [] }, /not limited/],
    ['leaves the longer addresses open', { addresses: PRIVATE.slice(0, 3) }, /not limited/],
    ['leaves the shorter addresses open', { addresses: PRIVATE.slice(3) }, /not limited/],
    ['wants an ending of the internet', { names: ['com'] }, /on the internet/],
    ['wants an ending that looks like a computer', { names: ['studio'] }, /on the internet/],
    ['wants an ending in another script', { names: ['xn--p1ai'] }, /on the internet/],
    ['wants a website', { names: ['bank.com'] }, /on the internet/],
    ['wants a website beside a good name', { names: ['studio-pc.local', 'bank.com'] }, /more than one computer/],
    ['wants two computers', { names: ['studio-pc.local', 'other-pc.local'] }, /more than one computer/],
    ['wants all names of the network', { names: ['local'] }, /on the internet/],
    ['wants everything that ends with a point', { names: ['.local'] }, /on the internet/],
    ['wants every name at once', { names: [''] }, /on the internet/],
    ['hides a name behind an empty sign', { names: ['studio-pc.local\0.com'] }, /on the internet/],
    ['wants all addresses', { addresses: [...PRIVATE, '0000000000000000'] }, /Addresses on the internet/],
    ['wants one address of the internet', { addresses: [...PRIVATE, '08080808ffffffff'] }, /Addresses on the internet/],
    ['begins private and goes on', { addresses: [...PRIVATE, '0a000000fe000000'] }, /Addresses on the internet/],
    ['has a mask with holes', { addresses: [...PRIVATE, '0a00000000ffffff'] }, /Addresses on the internet/],
    ['wants all long addresses', { addresses: [...PRIVATE, '00'.repeat(32)] }, /Addresses on the internet/],
    ['has another kind of name in the list', { limits: sequence(wrapped(0, limit(2, 'studio-pc.local'), ...names, limit(1, 'bank.com'))) }, /another kind/],
    ['says what is not allowed instead', { limits: sequence(wrapped(1, limit(2, 'bank.com'))) }, /Expected one value/],
    ['has a second list', { limits: sequence(wrapped(0, limit(2, 'studio-pc.local'), ...names), wrapped(1, limit(2, 'x'))) }, /Expected one value/],
    ['says from which depth a limit counts', { limits: sequence(wrapped(0, sequence(readRaw(limit(2, 'studio-pc.local')), wrapped(0, integer(3))), ...names)) }, /another form/],
    ['can make other authorities', { basic: sequence(yes) }, /more about itself/],
    ['is no authority at all', { basic: sequence() }, /more about itself/],
    ['signs other things too', { usage: bits(Buffer.from([0x86]), 1) }, /more about itself/],
    ['is for programs as well', { purposes: sequence(objectId('1.3.6.1.5.5.7.3.1'), objectId('1.3.6.1.5.5.7.3.3')) }, /more about itself/],
    ['does not say what it is for, so it is for all', { purposes: null }, /only for servers/],
    ['says something unknown', { more: [extension('1.2.3.4', false, sequence())] }, /more about itself/],
    ['has its limits twice', { more: [extension('2.5.29.30', true, sequence(wrapped(0, limit(2, 'com'))))] }, /twice/],
    ['calls itself like a company', { name: 'DigiCert Global Root' }, /Not the certificate/],
    ['is over', { days: -1 }, /Not valid today/],
    ['has a weaker key', { curve: 'P-224' }, /another kind/],
  ])('%s', (_, wanted, why) => { expect(refused(wanted)).toThrow(why); });

  it('can not speak for the network of a company', () => {
    expect(refused({ names: ['firma.local'] }, ['firma.local'])).toThrow('whole network');
    expect(refused({ names: ['firma.local'] }, ['berlin.firma.local'])).toThrow('whole network');
    expect(judge(madeByHand({ names: ['my-pc.local'] }).certificate, ['firma.local', 'y-pc.local']).names).toEqual(['my-pc.local']);
  });
});

function readRaw(sequenceOfOne: Buffer): Buffer { return readOne(sequenceOfOne, 0x30); }
it('reads only the one form that is allowed', () => {
  expect(readAll(Buffer.from('0401ff0500', 'hex')).map(({ tag }) => tag)).toEqual([4, 5]);
  for (const [what, hex] of [['cut off', '0405ff'], ['a length too long', '048101ff'], ['with a zero in front', `048200ff${'00'.repeat(255)}`], ['without an end', '0480ff0000'], ['a long tag', '1f810100'], ['nothing after the tag', '04']]) {
    expect(() => readAll(Buffer.from(hex ?? '', 'hex')), what).toThrow();
  }
});
