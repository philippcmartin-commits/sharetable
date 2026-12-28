import { X509Certificate } from 'node:crypto';
import { BlockList } from 'node:net';
import { bits, integer, objectId, sequence, yes } from '../../../server/src/network/der.ts';
import { readAll, readOne } from './readDer.ts';
import type { Value } from './readDer.ts';

/** `names`: the names of that one computer it can vouch for, besides private addresses. */
interface Judged { names: readonly string[]; /** The name in the list of the system. */ name: string }

const [SEQUENCE, OCTETS, NAME, ADDRESS, PERMITTED, EXTENSIONS] = [0x30, 0x04, 0x82, 0x87, 0xa0, 0xa3];
const id = (dotted: string): string => objectId(dotted).toString('hex');
const [CONSTRAINTS, KEY_USAGE, SUBTREES, PURPOSES, KEY_ID] = [id('2.5.29.19'), id('2.5.29.15'), id('2.5.29.30'), id('2.5.29.37'), id('2.5.29.14')];
/** An authority that can't make another one, that only signs certificates, and those only for servers. */
const ONLY: Readonly<Record<string, Buffer>> = {
  [CONSTRAINTS]: sequence(yes, integer(0)), [KEY_USAGE]: bits(Buffer.from([0x06]), 1), [PURPOSES]: sequence(objectId('1.3.6.1.5.5.7.3.1')),
};
/** Those that a program may not pass over if it doesn't know them. `PURPOSES` is known everywhere, and the one of ours isn't marked so. */
const CRITICAL = [CONSTRAINTS, KEY_USAGE, SUBTREES];

/** What `packages/server/src/network/certificates.ts` lets an authority sign: addresses that mean something only inside of a network. */
const PRIVATE = new BlockList();
for (const [network, prefix] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['127.0.0.0', 8], ['100.64.0.0', 10]] as const) PRIVATE.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [['fc00::', 7], ['fe80::', 10], ['::1', 128]] as const) PRIVATE.addSubnet(network, prefix, 'ipv6');

/**
 * Whether an authority may be installed on a computer of somebody who only got a link. The link could be from an attacker, and then so is the certificate: the
 * fingerprint fits all the same. So nothing in it is believed that could reach further than the one computer it is for:
 * - A type of name that isn't limited may be anything. So names and both kinds of addresses have to be limited, and nothing else may be in the way they are written.
 * - A name counts for everything that ends with it. `com` would be half of the internet, `company.local` the network of a company. So all names have to be those of one
 *   computer, none may be an ending on the internet, and none the network that this computer belongs to.
 * Throws with the reason, which is for a log and not for people.
 */
export function judgeAuthority(certificate: X509Certificate, now: Date, ownNetworks: readonly string[]): Judged {
  const name = /^CN=(ShareTable on [a-z0-9.-]{1,40} \([0-9a-f]{6}\))$/.exec(certificate.subject)?.[1];
  if (!name || certificate.issuer !== certificate.subject || !certificate.verify(certificate.publicKey)) throw new Error('Not the certificate of an authority of ShareTable');
  if (certificate.publicKey.asymmetricKeyType !== 'ec' || certificate.publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('A key of another kind');
  if (now < certificate.validFromDate || now > certificate.validToDate) throw new Error('Not valid today');
  const extensions = extensionsOf(certificate.raw);
  for (const one of CRITICAL) if (!extensions.get(one)?.isCritical) throw new Error('It is not limited');
  // Without this it would count for signed programs and mails too, where a limit for names says nothing.
  if (!extensions.has(PURPOSES)) throw new Error('It is not only for servers');
  for (const [one, { value }] of extensions) {
    if (ONLY[one] ? !ONLY[one].equals(value) : one !== SUBTREES && one !== KEY_ID) throw new Error('It says more about itself than expected');
  }
  const names = namesIn(extensions.get(SUBTREES)?.value ?? Buffer.alloc(0));
  for (const own of ownNetworks) for (const one of names) if (own === one || own.endsWith(`.${one}`)) throw new Error('It could vouch for the whole network of this computer');
  return { names, name };
}

interface Extension { isCritical: boolean; value: Buffer }
function extensionsOf(certificate: Buffer): Map<string, Extension> {
  const [content] = readAll(readOne(certificate, SEQUENCE));
  const last = content && readAll(content.content).at(-1);
  if (last?.tag !== EXTENSIONS) throw new Error('It has no extensions');
  const found = new Map<string, Extension>();
  for (const one of sequencesIn(readOne(last.content, SEQUENCE))) {
    const [key, ...rest] = readAll(one);
    const isCritical = rest.length === 2;
    const value = rest.at(-1);
    if (!key || value?.tag !== OCTETS || rest.length > 2 || (isCritical && !(rest[0]?.tag === 0x01 && rest[0].content.equals(Buffer.from([0xff]))))) throw new Error('An extension of another form');
    const type = `${key.tag.toString(16).padStart(2, '0')}${key.content.length.toString(16).padStart(2, '0')}${key.content.toString('hex')}`;
    if (found.has(type)) throw new Error('An extension that is there twice');
    found.set(type, { isCritical, value: value.content });
  }
  return found;
}
const sequencesIn = (bytes: Buffer): Buffer[] => readAll(bytes).map(({ tag, content }) => { if (tag !== SEQUENCE) throw new Error('Expected a sequence'); return content; });

/** The names, after everything else in the list was found to be inside of a private network. */
function namesIn(subtrees: Buffer): string[] {
  // One list, of what is allowed. A second one, of what isn't, says that somebody has something else in mind.
  const allowed = sequencesIn(readOne(readOne(subtrees, SEQUENCE), PERMITTED)).map((one): Value => {
    const [base, ...more] = readAll(one);
    if (!base || more.length > 0) throw new Error('A limit of another form');
    return base;
  });
  const names: string[] = [];
  const kinds = new Set<number>();
  for (const { tag, content } of allowed) {
    if (tag === NAME) names.push(content.toString('latin1'));
    else if (tag === ADDRESS) { if (!isPrivate(content)) throw new Error('Addresses on the internet'); kinds.add(content.length); }
    else throw new Error('A name of another kind');
  }
  if (names.length === 0 || kinds.size !== 2) throw new Error('A kind of address is not limited');
  const own = new Set(names.filter((one) => one !== 'localhost').map((one) => one.replace(/\.local$/, '')));
  if (own.size > 1) throw new Error('Names of more than one computer');
  for (const one of names) if (!isNameOfComputer(one)) throw new Error('A name on the internet');
  return names;
}
/** The same rule as in `packages/server/src/network/hosts.ts`: no ending on the internet has a digit or "-", apart from "xn--". */
function isNameOfComputer(name: string): boolean {
  if (name === 'localhost') return true;
  const plain = name.replace(/\.local$/, '');
  if (!/^(?=.{1,63}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(plain) || plain === 'local') return false;
  return plain !== name || (/[\d-]/.test(plain) && !plain.startsWith('xn--'));
}
/** An address and its mask: 4 and 4 bytes, or 16 and 16. The mask has to be the beginning of an address, and the whole network inside of one that is private. */
function isPrivate(bytes: Buffer): boolean {
  if (bytes.length !== 8 && bytes.length !== 32) return false;
  const half = bytes.length / 2;
  const [address, mask] = [bytes.subarray(0, half), bytes.subarray(half)];
  if (!/^1*0*$/.test([...mask].map((byte) => byte.toString(2).padStart(8, '0')).join('')) || address.some((byte, at) => (byte & ~(mask[at] ?? 0)) !== 0)) return false;
  const last = Buffer.from(address.map((byte, at) => byte | (~(mask[at] ?? 0) & 0xff)));
  return [address, last].every((one) => (half === 4 ? PRIVATE.check([...one].join('.'), 'ipv4') : PRIVATE.check((one.toString('hex').match(/.{4}/g) ?? []).join(':'), 'ipv6')));
}
