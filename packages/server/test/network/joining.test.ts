import { X509Certificate } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { JOIN_CERTIFICATE, newId, readJoinLink } from '@sharetable/shared';
import type { JoinLink } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { browser, firstAdmin } from '../app/client.ts';
import { REQUESTS_PER_MINUTE } from '../../src/http/limits.ts';
import { ask, set, until, world } from './world.ts';

const checks = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
beforeAll(() => { delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; });
afterAll(() => { if (checks !== undefined) process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checks; });

async function open() {
  const w = await world();
  const { ada } = await firstAdmin(w.running);
  const now = await set(ada, { kind: 'certificate', port: w.port }, (answer) => answer.addresses.length > 0);
  return { ...w, ada, now, ca: now.authority?.certificate ?? '', host: `studio-pc:${w.port}` };
}
const linkIn = (text: unknown): JoinLink => { const link = readJoinLink(String(text)); if (!link) throw new Error(`Not a link: ${String(text)}`); return link; };

it('a stranger gets the certificate of the authority at the door with an own one, and nothing else', async () => {
  const { port, ca, host, now, running } = await open();
  const given = await ask({ port, host, ca, path: JOIN_CERTIFICATE });
  expect([given.status, given.text]).toEqual([200, ca]);
  expect(given.text.match(/-----BEGIN [A-Z ]+-----/g)).toEqual(['-----BEGIN CERTIFICATE-----']);
  expect(new X509Certificate(given.text).fingerprint256.replaceAll(':', '').toLowerCase()).toBe(linkIn(now.joinLink).fingerprint);
  expect([given.headers['set-cookie'], given.headers['cache-control'], given.headers['content-type']]).toEqual([undefined, 'no-store', 'application/x-x509-ca-cert']);
  expect((await ask({ port, host, ca, method: 'POST', path: JOIN_CERTIFICATE, headers: { origin: `https://${host}` } })).status).toBe(404);
  expect((await ask({ port, host, ca, path: JOIN_CERTIFICATE, headers: { host: 'evil.example' } })).status).toBe(400);
  // The server for this computer has none, also while the door is open.
  const [asked, nowhere] = await Promise.all([JOIN_CERTIFICATE, '/join/nothing'].map(async (path) => { const answer = await fetch(`${running.url}${path}`); return [answer.status, ((await answer.json()) as { error: { code: string } }).error.code]; }));
  expect(asked).toEqual([404, 'notFound']);
  expect(asked).toEqual(nowhere);
});
it('it is limited like every other request of a stranger', async () => {
  const { port, ca, host } = await open();
  const answers: number[] = [];
  for (let nr = 0; nr <= REQUESTS_PER_MINUTE.public.address; nr += 1) answers.push((await ask({ port, host, ca, path: JOIN_CERTIFICATE })).status);
  expect(answers.slice(0, -1).every((status) => status === 200)).toBe(true);
  expect(answers.at(-1)).toBe(429);
});
it('behind a program in front there is no such page', async () => {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  const { joinLink } = await set(ada, { kind: 'proxy', port, address: 'https://tables.example.com', from: null, before: null }, (answer) => answer.addresses[0] === 'https://tables.example.com');
  expect(linkIn(joinLink)).toEqual({ origin: 'https://tables.example.com', fingerprint: null, invite: null, others: [] });
  expect((await ask({ port, host: 'tables.example.com', plain: true, path: JOIN_CERTIFICATE, headers: { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.9' } })).status).toBe(404);
});
it('a new authority is handed out at once', async () => {
  const { ada, port, ca, host } = await open();
  const { authority, joinLink } = await set(ada, { kind: 'certificate', port, newAuthority: true }, (answer) => answer.addresses.length > 0 && answer.authority?.certificate !== ca);
  await expect.poll(async () => (await ask({ port, host, ca: authority?.certificate ?? '', path: JOIN_CERTIFICATE })).text).toBe(authority?.certificate);
  expect(new X509Certificate(authority?.certificate ?? '').fingerprint256.replaceAll(':', '').toLowerCase()).toBe(linkIn(joinLink).fingerprint);
});
it('an invite is accepted through the link, by a computer that knows nothing but the link', async () => {
  const { ada, port } = await open();
  const { joinLink, secret } = (await ada.send('POST', '/users/invites', { email: 'eve@example.com' })).body;
  const link = linkIn(joinLink);
  expect(link).toMatchObject({ origin: `https://studio-pc:${port}`, invite: secret, others: [`https://studio-pc.local:${port}`, `https://192.168.7.7:${port}`] });
  const host = new URL(link.origin).host;
  // As the app does it: without trust first, then only with what the link vouches for.
  const checksNow = process.env['NODE_TLS_REJECT_UNAUTHORIZED'];
  process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';
  const ca = (await ask({ port, host, path: JOIN_CERTIFICATE })).text;
  if (checksNow === undefined) delete process.env['NODE_TLS_REJECT_UNAUTHORIZED']; else process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = checksNow;
  expect(new X509Certificate(ca).fingerprint256.replaceAll(':', '').toLowerCase()).toBe(link.fingerprint);
  const accepted = await ask({ port, host, ca, method: 'POST', path: '/api/v1/invites/accept', body: { secret: link.invite, name: 'Eve', password: PASSWORD }, headers: { origin: link.origin } });
  expect(accepted.status).toBe(200);
  expect((await ada.send('GET', '/users/invites')).body).toMatchObject({ invites: [], canJoin: true });
});
it('whoever may invite but not manage settings gets the link, and learns no more about the network', async () => {
  const { running, ada, port } = await open();
  const cleoId = newId('user');
  const { accounts } = running.parts;
  accounts.data.users.add({ id: cleoId, email: 'cleo@example.com', name: 'Cleo', passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: new Date().toISOString() });
  await ada.send('PUT', '/installation-permissions', { principal: { type: 'user', id: cleoId }, permission: 'users.manage' });
  const cleo = browser(running.url);
  await cleo.send('POST', '/session', { email: 'cleo@example.com', password: PASSWORD });
  expect((await cleo.send('GET', '/network')).code).toBe('notAllowed');
  const made = await cleo.send('POST', '/users/invites', { email: 'eve@example.com' });
  expect(Object.keys(made.body).sort()).toEqual(['expiresAt', 'joinLink', 'secret']);
  expect(linkIn(made.body.joinLink).origin).toBe(`https://studio-pc:${port}`);
  expect(Object.keys((await cleo.send('GET', '/users/invites')).body).sort()).toEqual(['canJoin', 'canMail', 'invites']);

  await set(ada, { kind: 'off' }, (answer) => answer.addresses.length === 0 && answer.joinLink === null);
  const closed = await cleo.send('POST', '/users/invites', { email: 'fay@example.com' });
  expect([closed.status, closed.body.joinLink]).toEqual([200, null]);
  expect((await cleo.send('GET', '/users/invites')).body.canJoin).toBe(false);
});
it('tells the program that keeps the server running how others get in, once for each change', async () => {
  const told: unknown[] = [];
  const { running, port } = await world(undefined, { onDoor: (door) => { told.push(door); } });
  const { ada } = await firstAdmin(running);
  const { joinLink } = await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  // The same once more is no news.
  await set(ada, { kind: 'certificate', port }, (answer) => answer.addresses.length > 0);
  await set(ada, { kind: 'proxy', port, address: 'https://tables.example.com', from: null, before: null }, (answer) => answer.addresses[0] === 'https://tables.example.com');
  await set(ada, { kind: 'off' }, (answer) => answer.addresses.length === 0);
  await until(() => told.at(-1), (last) => last === null);
  expect(told).toEqual([{ port, link: joinLink }, { port: null, link: expect.stringMatching(/^https:\/\/tables\.example\.com\/join#/) as string }, null]);
});
