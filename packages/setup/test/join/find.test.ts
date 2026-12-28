import { once } from 'node:events';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { makeAuthority } from '../../../server/src/network/certificates.ts';
import type { JoinLink } from '../../../shared/src/api/joinLink.ts';
import { findServer, reachServer } from '../../src/join/find.ts';
import { door, madeByHand } from './world.ts';

const quick = { answerMs: 1500 };
const find = (link: JoinLink) => findServer(link, quick);
const nobody = 'https://127.0.0.1:1';

it('finds a server whose certificate is the one of the link, and sends it nothing about the person', async () => {
  const { link, origin, authority, seen } = await door();
  expect(await find(link)).toEqual({ origin, others: [], authority: { pem: authority, fingerprint: link.fingerprint, name: expect.stringMatching(/^ShareTable on studio-pc/) as string, names: ['studio-pc', 'studio-pc.local', 'localhost'] } });
  expect(seen.map(({ method, url, body }) => [method, url, body])).toEqual([['GET', '/join/certificate', ''], ['GET', '/api/v1/setup', '']]);
  expect(JSON.stringify(seen)).not.toMatch(/secret-of-the-invite|cookie|authorization|user-agent/i);
});
it('tries the other addresses, and says at which one it was', async () => {
  const { link, origin } = await door();
  expect(await find({ ...link, origin: nobody, others: [origin] })).toMatchObject({ origin, others: [nobody] });
  const other = await door();
  // Another computer has got the address meanwhile. That is no reason to give up, and none to believe it.
  expect(await find({ ...link, origin: other.origin, others: [origin] })).toMatchObject({ origin });
  expect(other.seen).toHaveLength(1);
});
it('stops at another certificate before anything else is asked', async () => {
  const { link, seen } = await door();
  expect(await find({ ...link, fingerprint: 'ab'.repeat(32) })).toBe('otherCertificate');
  expect(seen.map(({ url }) => url)).toEqual(['/join/certificate']);
});
it('stops at one that could vouch for more than it should, although it is the one of the link', async () => {
  const { link, seen } = await door({ authority: madeByHand({ names: ['com'] }) });
  expect(await find(link)).toBe('notAllowed');
  expect(seen).toHaveLength(1);
});
it('notices somebody in the middle who hands out the right certificate but does not have its key', async () => {
  const real = makeAuthority(['studio-pc.local', 'localhost'], new Date());
  const { link, seen } = await door({ handsOut: real.certificate });
  expect(await find(link)).toBe('notTrusted');
  expect(seen.map(({ url }) => url)).toEqual(['/join/certificate']);
});
it('notices a certificate for another address', async () => { expect(await find((await door({ hosts: ['192.168.7.7'] })).link)).toBe('notTrusted'); });
it('needs an ordinary certificate if the link has no fingerprint', async () => {
  const { link, seen } = await door();
  expect(await find({ ...link, fingerprint: null })).toBe('notTrusted');
  expect(seen).toEqual([]);
});
it('is told rubbish, too much, or a way to somewhere else', async () => {
  const target = await door();
  const { authority, link } = target;
  const answering = async (status: number, body: string, headers: Record<string, string> = {}) => find({ ...link, origin: (await door({ answers: (_, response) => { response.writeHead(status, headers).end(body); } })).origin });
  expect(await answering(200, 'hello')).toBe('noShareTable');
  expect(await answering(200, '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----')).toBe('noShareTable');
  expect(await answering(404, authority)).toBe('noShareTable');
  expect(await answering(200, `${authority}${'x'.repeat(200_000)}`)).toBe('noShareTable');
  expect(await answering(302, '', { location: `${target.origin}/join/certificate` })).toBe('noShareTable');
  expect(target.seen).toEqual([]);
});
it('knows a ShareTable from another server with a good certificate', async () => {
  const made = makeAuthority(['studio-pc.local', 'localhost'], new Date());
  for (const said of ['{}', 'null', '<html>', '{"needed":"yes"}']) {
    const { link } = await door({ authority: made, answers: ({ url }, response) => { response.end(url === '/join/certificate' ? made.certificate : said); } });
    expect(await find(link), said).toBe('noShareTable');
  }
});
it('does not wait for ever', async () => {
  const silent = createServer(() => {}).listen(0, '127.0.0.1');
  await once(silent, 'listening');
  const { link } = await door();
  const slow = await door({ answers: (_, response) => { response.writeHead(200); const drip = setInterval(() => response.write('-'), 50); response.on('close', () => { clearInterval(drip); }); } });
  const began = Date.now();
  expect(await findServer({ ...link, origin: `https://127.0.0.1:${(silent.address() as AddressInfo).port}` }, { answerMs: 300 })).toBe('notFound');
  expect(await findServer({ ...link, origin: slow.origin }, { answerMs: 300 })).toBe('notFound');
  expect(Date.now() - began).toBeLessThan(2500);
  silent.close();
});
it('says that nobody answers', async () => { expect(await find({ origin: nobody, others: ['https://studio-pc.invalid:4343'], fingerprint: 'ab'.repeat(32), invite: null })).toBe('notFound'); });

it('finds one again that is known, at any of its addresses, and only with its own certificate', async () => {
  const { origin, authority } = await door();
  expect(await reachServer({ origin: nobody, others: [origin], authority }, quick)).toEqual({ origin });
  expect(await reachServer({ origin, others: [], authority: (await door()).authority }, quick)).toBe('notTrusted');
  expect(await reachServer({ origin: nobody, others: [], authority }, quick)).toBe('notFound');
});
