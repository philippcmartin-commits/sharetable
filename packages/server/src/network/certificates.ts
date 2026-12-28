import { X509Certificate, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { isIP } from 'node:net';
import { bits, bytes, integer, objectId, plain, sequence, set, text, time, wrapped, yes } from './der.ts';

/** Our own small certificate authority. Other devices install its certificate once, then they trust this server and nothing else. */
export interface Authority { /** PEM, public. */ certificate: string; /** PEM. Whoever has it can stand in for this server. */ privateKey: string }
export interface ServerCertificate { cert: string; key: string; validUntil: Date }

const DAY = 86_400_000;
const AUTHORITY_DAYS = 3650;
/** Apple refuses certificates that are valid for longer than 398 days, wherever they come from. */
const SERVER_DAYS = 200;
/** Clocks of phones and laptops differ. */
const EARLIER_MS = DAY;

const ALGORITHM = sequence(objectId('1.2.840.10045.4.3.2'));
const KEY_USAGE = { signsCertificates: bits(Buffer.from([0x06]), 1), signs: bits(Buffer.from([0x80]), 7) };
const extension = (id: string, critical: boolean, value: Buffer): Buffer => sequence(objectId(id), ...(critical ? [yes] : []), bytes(value));
const nameOf = (common: string): Buffer => sequence(set(sequence(objectId('2.5.4.3'), text(common))));

/** Private and own addresses. The authority can speak for no other, so its key is worth little to a thief: no website can be faked with it. */
const PRIVATE: readonly [string, string][] = [
  ['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'], ['169.254.0.0', '255.255.0.0'], ['127.0.0.0', '255.0.0.0'], ['100.64.0.0', '255.192.0.0'],
];
const PRIVATE_V6: readonly [string, string][] = [['fc00::', 'fe00::'], ['fe80::', 'ffc0::'], ['::1', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff']];

const newKey = (): { privateKey: KeyObject; publicKey: KeyObject } => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const keyId = (key: KeyObject): Buffer => createHash('sha1').update(key.export({ type: 'spki', format: 'der' })).digest();
const pem = (der: Buffer): string => `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{64}(?=.)/g, '$&\n')}\n-----END CERTIFICATE-----\n`;

const FOR_SERVERS = sequence(objectId('1.3.6.1.5.5.7.3.1'));

/** `names`: the host names of this computer, the only ones the authority may ever sign, apart from private addresses. */
export function makeAuthority(names: readonly string[], now: Date): Authority {
  const { privateKey, publicKey } = newKey();
  // A part of the key in the name: somebody with two of our servers can tell them apart in the list of their device.
  // no text
  const name = nameOf(`ShareTable on ${(names[0] ?? 'this computer').slice(0, 40)} (${keyId(publicKey).toString('hex').slice(0, 6)})`);
  const allowed = wrapped(0, ...names.map((one) => sequence(plain(2, Buffer.from(one, 'ascii')))), ...[...PRIVATE, ...PRIVATE_V6].map(([address, mask]) => sequence(plain(7, Buffer.concat([addressBytes(address), addressBytes(mask)])))));
  const certificate = signed({
    issuer: name, subject: name, publicKey, signer: privateKey, from: now, days: AUTHORITY_DAYS, extensions: [
      extension('2.5.29.19', true, sequence(yes, integer(0))),
      extension('2.5.29.15', true, KEY_USAGE.signsCertificates),
      extension('2.5.29.30', true, sequence(allowed)),
      // Only for servers. Windows would believe it for signed programs and mails as well, where the limits for names say nothing.
      extension('2.5.29.37', false, FOR_SERVERS),
      extension('2.5.29.14', false, bytes(keyId(publicKey))),
    ],
  });
  return { certificate, privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };
}

/** For the server itself, with a new key each time. `hosts`: names and addresses, as people type them. */
export function makeServerCertificate(authority: Authority, hosts: readonly string[], now: Date): ServerCertificate {
  const { privateKey, publicKey } = newKey();
  const signer = createPrivateKey(authority.privateKey);
  const from = new X509Certificate(authority.certificate);
  const certificate = signed({
    issuer: subjectOf(from), subject: nameOf(hosts[0] ?? 'localhost'), publicKey, signer, from: now, days: SERVER_DAYS, extensions: [
      extension('2.5.29.19', true, sequence()),
      extension('2.5.29.15', true, KEY_USAGE.signs),
      extension('2.5.29.37', false, FOR_SERVERS),
      extension('2.5.29.17', false, sequence(...hosts.map((host) => (isIP(host) ? plain(7, addressBytes(host)) : plain(2, Buffer.from(host, 'ascii')))))),
      extension('2.5.29.35', false, sequence(plain(0, keyId(createPublicKey(signer))))),
      extension('2.5.29.14', false, bytes(keyId(publicKey))),
    ],
  });
  return { cert: `${certificate}${authority.certificate}`, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, validUntil: new X509Certificate(certificate).validToDate };
}

/** What a person compares on both devices. */
export const fingerprintOf = (certificate: string): string => new X509Certificate(certificate).fingerprint256;
/** false: it is over, or the clock was wrong when it was made. */
export function isValidAt(certificate: string, now: Date): boolean { const { validFromDate, validToDate } = new X509Certificate(certificate); return now >= validFromDate && now <= validToDate; }
export const validUntil = (certificate: string): string => new X509Certificate(certificate).validToDate.toISOString();

interface Contents { issuer: Buffer; subject: Buffer; publicKey: KeyObject; signer: KeyObject; from: Date; days: number; extensions: Buffer[] }
function signed({ issuer, subject, publicKey, signer, from, days, extensions }: Contents): string {
  const serial = randomBytes(16);
  const content = sequence(
    wrapped(0, integer(2)), integer(serial), ALGORITHM, issuer,
    sequence(time(new Date(from.getTime() - EARLIER_MS)), time(new Date(from.getTime() + days * DAY))),
    subject, publicKey.export({ type: 'spki', format: 'der' }), wrapped(3, sequence(...extensions)),
  );
  return pem(sequence(content, ALGORITHM, bits(sign('sha256', content, signer))));
}

/** The name exactly as it stands in the certificate, because issuer and subject are compared byte by byte. */
function subjectOf(certificate: X509Certificate): Buffer {
  const common = /^CN=(.*)$/m.exec(certificate.subject)?.[1];
  if (!common) throw new Error('The certificate of the authority has no name');
  return nameOf(common);
}

function addressBytes(address: string): Buffer {
  if (isIP(address) === 4) return Buffer.from(address.split('.').map(Number));
  const [head = '', tail] = address.split('::');
  const groups = (part: string): string[] => (part === '' ? [] : part.split(':'));
  const [front, back] = [groups(head), groups(tail ?? '')];
  const all = tail === undefined ? front : [...front, ...Array<string>(8 - front.length - back.length).fill('0'), ...back];
  return Buffer.from(all.map((group) => group.padStart(4, '0')).join(''), 'hex');
}
