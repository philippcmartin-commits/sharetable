import { X509Certificate } from 'node:crypto';
import { request } from 'node:https';
import { checkServerIdentity } from 'node:tls';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { JOIN_CERTIFICATE, readJoinLink } from '@toastable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { firstAdmin } from '../app/client.ts';
import { set, signIn, world } from './world.ts';

/** As Tailscale gives them out. */
const MEMBER = '100.101.102.103';
const checks = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
beforeAll(() => { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; });
afterAll(() => { if (checks !== undefined) process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checks; });

/** Somebody far away: only the address inside the private network leads here, and the certificate has to be right for exactly that one. */
function ask(port: number, path: string, { ca, body, address = MEMBER }: { ca?: string; body?: unknown; address?: string } = {}): Promise<{ status: number; text: string }> {
  const host = `${address}:${port}`;
  return new Promise((done) => {
    const sent = request({
      host: '127.0.0.1', port, path, agent: false, method: body === undefined ? 'GET' : 'POST', ...(ca === undefined ? { rejectUnauthorized: false } : { ca }),
      checkServerIdentity: (_, shown) => checkServerIdentity(address, shown),
      headers: { host, origin: `https://${host}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    }, (answer) => { let text = ''; answer.on('data', (part) => { text += part; }).on('end', () => { done({ status: answer.statusCode ?? 0, text }); }); });
    sent.on('error', (error) => { done({ status: 0, text: (error as { code?: string }).code ?? error.message }); });
    sent.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

it('a computer that joins a private network later can be reached there, and an invited person comes in with nothing but the link', async () => {
  const { running, hosts, port } = await world();
  const { ada } = await firstAdmin(running);
  await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  // Somebody installs the program for the private network.
  hosts.addresses = ['192.168.7.7', MEMBER];
  await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.includes(`https://${MEMBER}:${port}`));

  const link = readJoinLink((await ada.send('POST', '/users/invites', { email: 'eve@example.com' })).body.joinLink);
  expect(link?.others).toContain(`https://${MEMBER}:${port}`);
  const ca = (await ask(port, JOIN_CERTIFICATE)).text;
  expect(new X509Certificate(ca).fingerprint256.replaceAll(':', '').toLowerCase()).toBe(link?.fingerprint);
  expect((await ask(port, '/api/v1/invites/accept', { ca, body: { secret: link?.invite, name: 'Eve', password: PASSWORD } })).status).toBe(200);
  expect((await ask(port, '/api/v1/session', { ca, body: { email: 'eve@example.com', password: PASSWORD } })).status).toBe(200);
  // The office stays as it was.
  expect((await signIn(port, `studio-pc:${port}`, { ca })).status).toBe(200);
  // Another member is not this computer.
  expect((await ask(port, '/', { ca, address: '100.101.102.104' })).text).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
});
it('leaving the private network takes its address back, for the link and for the certificate', async () => {
  const { running, hosts, port } = await world();
  const { ada } = await firstAdmin(running);
  hosts.addresses = [MEMBER];
  const { authority } = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.includes(`https://${MEMBER}:${port}`));
  const ca = authority?.certificate ?? '';
  expect((await ask(port, JOIN_CERTIFICATE, { ca })).status).toBe(200);
  hosts.addresses = ['192.168.7.7'];
  const { joinLink } = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.includes(`https://192.168.7.7:${port}`));
  expect(joinLink).not.toContain(MEMBER);
  expect((await ask(port, JOIN_CERTIFICATE, { ca })).text).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
});
