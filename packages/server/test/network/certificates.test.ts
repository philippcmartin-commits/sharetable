import { X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fingerprintOf, makeAuthority, makeServerCertificate } from '../../src/network/certificates.ts';
import { integer, objectId, sequence, time } from '../../src/network/der.ts';

const NAMES = ['studio-pc', 'studio-pc.local', 'localhost'];
const HOSTS = [...NAMES, '192.168.1.20', '127.0.0.1', 'fd12:3456::20'];
const now = new Date();
const authority = makeAuthority(NAMES, now);

/** A client that trusts nothing but this authority and asks for a host, like a phone that installed the certificate. Node leaves the whole check to OpenSSL. */
async function ask(server: { cert: string; key: string }, host: string, trusted = authority.certificate): Promise<string> {
  const listening = createServer(server, (_request, response) => { response.end('hello'); }).listen(0, '127.0.0.1');
  await once(listening, 'listening');
  try {
    return await new Promise((resolve) => {
      const isAddress = /^[\d.]+$|:/.test(host);
      request({ host: '127.0.0.1', port: (listening.address() as AddressInfo).port, ca: trusted, rejectUnauthorized: true, agent: false, ...(isAddress ? { headers: { host } } : { servername: host, headers: { host } }) }, (response) => {
        response.resume().on('end', () => { resolve('trusted'); });
      }).on('error', (error) => { const { code } = error as { code?: string }; resolve(code && code !== 'UNSPECIFIED' ? code : error.message); }).end();
    });
  } finally { listening.close(); }
}

const checks = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
beforeAll(() => { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; });
afterAll(() => { if (checks !== undefined) process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checks; });

test('the authority is only for servers, not for programs or mails', () => {
  expect(new X509Certificate(authority.certificate).keyUsage).toEqual(['1.3.6.1.5.5.7.3.1']);
});

test('a device that trusts the authority trusts the server under each of its names', async () => {
  const server = makeServerCertificate(authority, HOSTS, now);
  for (const host of [...NAMES, '127.0.0.1']) expect([host, await ask(server, host)]).toEqual([host, 'trusted']);
  const [own] = server.cert.split(/(?<=-----END CERTIFICATE-----\n)/);
  const certificate = new X509Certificate(own ?? '');
  for (const host of ['192.168.1.20', 'fd12:3456::20']) expect(certificate.checkIP(host)).toBeTruthy();
  expect([certificate.ca, new X509Certificate(authority.certificate).ca]).toEqual([false, true]);
  expect(certificate.checkIssued(new X509Certificate(authority.certificate))).toBe(true);
  expect((certificate.validToDate.getTime() - certificate.validFromDate.getTime()) / 86_400_000).toBeLessThan(398);
});

test('another name, another authority and a certificate that is over are refused', async () => {
  const server = makeServerCertificate(authority, HOSTS, now);
  expect(await ask(server, 'other-pc')).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
  expect(await ask(server, 'localhost', makeAuthority(NAMES, now).certificate)).not.toBe('trusted');
  expect(await ask(makeServerCertificate(authority, HOSTS, new Date(now.getTime() - 201 * 86_400_000)), 'localhost')).toBe('CERT_HAS_EXPIRED');
});

test('with the key of the authority nobody can stand in for another website or address', async () => {
  for (const host of ['bank.example', 'studio-pc.example', 'evil.com']) expect([host, await ask(makeServerCertificate(authority, [host], now), host)]).toEqual([host, 'permitted subtree violation']);
  expect(await ask(makeServerCertificate(authority, ['localhost', '93.184.216.34'], now), 'localhost')).toBe('permitted subtree violation');
  expect(await ask(makeServerCertificate(authority, ['localhost', '2606:2800::1'], now), 'localhost')).toBe('permitted subtree violation');
});

test('a certificate of the server can not sign further ones', async () => {
  const server = makeServerCertificate(authority, HOSTS, now);
  const [own = ''] = server.cert.split(/(?<=-----END CERTIFICATE-----\n)/);
  const second = makeServerCertificate({ certificate: own, privateKey: server.key }, ['localhost'], now);
  expect(await ask({ ...second, cert: `${second.cert}${authority.certificate}` }, 'localhost')).not.toBe('trusted');
});

test('serial numbers and keys are new each time, and the fingerprint is the one that devices show', () => {
  const made = Array.from({ length: 50 }, () => new X509Certificate(makeServerCertificate(authority, HOSTS, now).cert));
  expect(new Set(made.map((one) => one.serialNumber)).size).toBe(50);
  expect(new Set(made.map((one) => one.fingerprint256)).size).toBe(50);
  expect(fingerprintOf(authority.certificate)).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test('numbers, object IDs and times are written the one right way', () => {
  expect(integer(Buffer.from([0, 0, 0x7f])).toString('hex')).toBe('02017f');
  expect(integer(Buffer.from([0x80])).toString('hex')).toBe('02020080');
  expect(integer(Buffer.from([0, 0])).toString('hex')).toBe('020100');
  expect(objectId('1.2.840.10045.4.3.2').toString('hex')).toBe('06082a8648ce3d040302');
  expect(objectId('2.5.29.15').toString('hex')).toBe('0603551d0f');
  expect(time(new Date('2049-12-31T23:59:59Z')).toString('latin1').slice(2)).toBe('491231235959Z');
  expect(time(new Date('2050-01-01T00:00:00Z')).toString('latin1').slice(2)).toBe('20500101000000Z');
  expect(sequence(Buffer.alloc(200)).subarray(0, 3).toString('hex')).toBe('3081c8');
  expect(sequence(Buffer.alloc(300)).subarray(0, 4).toString('hex')).toBe('3082012c');
});
