import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach } from 'vitest';
import { fingerprintOf, makeAuthority, makeServerCertificate } from '../../../server/src/network/certificates.ts';
import { bits, bytes, integer, objectId, plain, sequence, set, text, time, wrapped, yes } from '../../../server/src/network/der.ts';
import type { JoinLink } from '../../../shared/src/api/joinLink.ts';

const DAY = 86_400_000;
const ends: (() => void)[] = [];
afterEach(() => { for (const end of ends.splice(0)) end(); });

export interface Seen { method: string; url: string; headers: string[]; body: string }
type Answers = (request: IncomingMessage, response: ServerResponse) => void;
/** What a ShareTable answers at its door, as far as somebody without an account can see it. */
const likeShareTable = (certificate: string): Answers => ({ url }, response) => {
  if (url === '/join/certificate') response.writeHead(200, { 'content-type': 'application/x-x509-ca-cert' }).end(certificate);
  else if (url === '/api/v1/setup') response.writeHead(200, { 'content-type': 'application/json' }).end('{"needed":false}');
  else response.writeHead(404).end();
};
interface Door { origin: string; port: number; link: JoinLink; authority: string; /** Everything that arrived. */ seen: Seen[] }

/** A door on this computer, with the certificates that the server itself makes. `handsOut`: another certificate than the one it uses. */
export async function door({ authority = makeAuthority(['studio-pc', 'studio-pc.local', 'localhost'], new Date()), handsOut = authority.certificate, hosts = ['127.0.0.1', 'localhost'], answers = likeShareTable(handsOut) }: {
  authority?: { certificate: string; privateKey: string }; handsOut?: string; hosts?: string[]; answers?: Answers;
} = {}): Promise<Door> {
  const seen: Seen[] = [];
  const server = createServer(makeServerCertificate(authority, hosts, new Date()), (request, response) => {
    const one: Seen = { method: request.method ?? '', url: request.url ?? '', headers: request.rawHeaders, body: '' };
    seen.push(one);
    request.on('data', (part) => { one.body += String(part); });
    answers(request, response);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  ends.push(() => { server.close(); server.closeAllConnections(); });
  const { port } = server.address() as AddressInfo;
  const origin = `https://127.0.0.1:${port}`;
  return { origin, port, authority: handsOut, seen, link: { origin, fingerprint: fingerprintOf(handsOut).replaceAll(':', '').toLowerCase(), invite: 'secret-of-the-invite', others: [] } };
}

export const PRIVATE: readonly string[] = ['0a000000ff000000', 'ac100000fff00000', 'c0a80000ffff0000', `fc${'00'.repeat(15)}fe${'00'.repeat(15)}`];
export const SERVERS = sequence(objectId('1.3.6.1.5.5.7.3.1'));
export interface Wanted {
  names?: string[]; addresses?: readonly string[]; /** Instead of the whole list of limits. null: none at all. */ limits?: Buffer | null; isCritical?: boolean; name?: string; days?: number;
  basic?: Buffer; usage?: Buffer; /** What it is for. null: it doesn't say. */ purposes?: Buffer | null; more?: Buffer[]; curve?: string;
}
export const limit = (tag: number, content: string | Buffer): Buffer => sequence(plain(tag, typeof content === 'string' ? Buffer.from(content, 'latin1') : content));
export const extension = (id: string, critical: boolean, value: Buffer): Buffer => sequence(objectId(id), ...(critical ? [yes] : []), bytes(value));

/** An authority as somebody could make it who wants to be trusted for more than one computer. Without anything given it is a good one. */
export function madeByHand({ names = ['studio-pc.local'], addresses = PRIVATE, limits, isCritical = true, name = 'ShareTable on studio-pc.local (abc123)', days = 300, basic, usage, purposes = SERVERS, more = [], curve = 'P-256' }: Wanted = {}): { certificate: string; privateKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: curve });
  const subject = sequence(set(sequence(objectId('2.5.4.3'), text(name))));
  const list = limits === undefined ? sequence(wrapped(0, ...names.map((one) => limit(2, one)), ...addresses.map((one) => limit(7, Buffer.from(one, 'hex'))))) : limits;
  const algorithm = sequence(objectId('1.2.840.10045.4.3.2'));
  const now = Date.now();
  const content = sequence(
    wrapped(0, integer(2)), integer(randomBytes(16)), algorithm, subject, sequence(time(new Date(now - 2 * DAY)), time(new Date(now + days * DAY))), subject, publicKey.export({ type: 'spki', format: 'der' }),
    wrapped(3, sequence(
      extension('2.5.29.19', true, basic ?? sequence(yes, integer(0))), extension('2.5.29.15', true, usage ?? bits(Buffer.from([0x06]), 1)),
      ...(list === null ? [] : [extension('2.5.29.30', isCritical, list)]), ...(purposes === null ? [] : [extension('2.5.29.37', false, purposes)]),
      extension('2.5.29.14', false, bytes(createHash('sha1').update(publicKey.export({ type: 'spki', format: 'der' })).digest())), ...more,
    )),
  );
  const der = sequence(content, algorithm, bits(sign('sha256', content, privateKey)));
  return { certificate: `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{64}(?=.)/g, '$&\n')}\n-----END CERTIFICATE-----\n`, privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };
}
