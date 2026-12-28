import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writeJoinLink } from '../../../shared/src/api/joinLink.ts';
import { door, madeByHand } from '../join/world.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

const INVITE = 'secret-of-the-invite';

it('connects: shows what the link leads to, installs the certificate after a yes, and only then hands the invite on', async () => {
  const { link, origin, authority, seen } = await door();
  const { setting, computer, known, place, here } = freshSetting();
  const zoe = await new Visitor(setting).go('/connect');
  // As it comes out of a mail.
  await zoe.send('/connect', { link: `  ${writeJoinLink(link).replace('#', '#\r\n')}\n` });
  expect([zoe.path, zoe.title]).toEqual(['/trust', 'Is this the right one?']);
  expect(zoe.text).toContain(new URL(origin).host);
  expect(zoe.text).toContain('ShareTable on studio-pc');
  expect(zoe.page).not.toContain(INVITE);
  expect([computer.asked, existsSync(place.folder), known.servers]).toEqual([[], false, []]);

  await zoe.send('/trust');
  expect(computer.asked).toEqual(['menu', 'trust', 'tab usual']);
  expect(zoe.gone).toBe(`${origin}/invite#${INVITE}`);
  expect(known.servers).toEqual([{ origin, others: [], authority }]);
  // The browser is the first to tell the server.
  expect(JSON.stringify(seen)).not.toContain(INVITE);
  const written = readdirSync(here, { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && /\.(json|txt)$/.test(one.name)).map((one) => readFileSync(join(one.parentPath, one.name), 'utf8')).join('\n');
  expect(written).toContain(origin);
  expect(written).not.toContain(INVITE);
  // The app is here now, and no server.
  expect([place.hasAppOnly, place.isInstalled, place.current]).toEqual([true, false, '1.0.0']);
});
it('opens the server itself if there is no invite in the link', async () => {
  const { link, origin } = await door();
  const zoe = await new Visitor(freshSetting().setting).send('/connect', { link: writeJoinLink({ ...link, invite: null }) });
  expect((await zoe.send('/trust')).gone).toBe(`${origin}/`);
});
it('says no when the person or Windows says no, and keeps nothing', async () => {
  const { link } = await door();
  const { setting, known } = freshSetting({ computer: madeUpComputer({ trust: 'refused' }) });
  const zoe = await new Visitor(setting).send('/connect', { link: writeJoinLink(link) });
  await zoe.send('/trust');
  expect([zoe.path, zoe.gone, known.servers]).toEqual(['/not-trusted', null, []]);
  expect(zoe.page).toContain('href="trust"');
  expect((await zoe.go('/trust')).path).toBe('/trust');
});
it('keeps a server whose certificate was installed, also if the person went back while Windows asked', async () => {
  const { link, origin } = await door();
  let answer: (() => void) | undefined;
  const computer = { ...madeUpComputer(), trust: () => new Promise<'done'>((done) => { answer = () => { done('done'); }; }) };
  const { setting, known } = freshSetting({ computer });
  const zoe = await new Visitor(setting).send('/connect', { link: writeJoinLink(link) });
  const going = zoe.send('/trust');
  while (!zoe.guide.isBusy) await new Promise((done) => { setTimeout(done, 20); });
  const goBack = () => zoe.guide.answer({ method: 'GET', path: '/back', query: new URLSearchParams(), form: new URLSearchParams(), languages: ['en'] });
  // Before Windows asks, and while it does.
  await goBack();
  while (!answer) await new Promise((done) => { setTimeout(done, 20); });
  await goBack();
  answer();
  await going;
  expect([zoe.gone, known.servers.map((one) => one.origin)]).toEqual([`${origin}/invite#${INVITE}`, [origin]]);
});
it('leaves the certificate as a file where every browser has a list of its own', async () => {
  const { link, origin, authority } = await door();
  const { setting, here, known } = freshSetting({ computer: madeUpComputer({ trust: 'byHand' }) });
  const zoe = await new Visitor(setting).send('/connect', { link: writeJoinLink(link) });
  await zoe.send('/trust');
  expect([zoe.path, known.servers]).toEqual(['/by-hand', []]);
  const file = join(here, 'downloads', 'ShareTable certificate.crt');
  expect(zoe.text).toContain(file);
  expect(new X509Certificate(readFileSync(file)).raw.equals(new X509Certificate(authority).raw)).toBe(true);
  expect((await zoe.send('/open-found')).gone).toBe(`${origin}/invite#${INVITE}`);
});

it.each([
  ['', 'This is no link'], ['studio.local', 'This is no link'], ['https://studio.local:4343/invite#abcdefghijklmnopqrst', '“/join”'], ['https://studio.local:4343/join', 'A part of the link is missing'],
  [`https://studio.local:4343/join#1.${'ab'.repeat(20)}.x`, 'A part of the link is missing'], ['http://studio.local:4343/join#1...', 'A part of the link is missing'],
])('says what is wrong with the link %j', async (link, says) => {
  const zoe = await new Visitor(freshSetting().setting).send('/connect', { link });
  expect([zoe.path, zoe.text.includes(says)]).toEqual(['/connect', true]);
});
it('goes no further with a wrong certificate, and says so plainly', async () => {
  const { link } = await door();
  const { setting, computer } = freshSetting();
  const zoe = await new Visitor(setting).send('/connect', { link: writeJoinLink({ ...link, fingerprint: 'cd'.repeat(32) }) });
  expect([zoe.path, zoe.title]).toEqual(['/problem', 'Not connected, because something is wrong']);
  const bad = await door({ authority: madeByHand({ names: ['bank.com'] }) });
  await zoe.send('/connect', { link: writeJoinLink(bad.link) });
  expect([zoe.path, zoe.title]).toEqual(['/problem', 'Not connected, for your safety']);
  // Also not by going straight to the next question.
  expect((await zoe.go('/trust')).path).toBe('/connect');
  expect((await zoe.send('/trust')).path).toBe('/connect');
  expect((await zoe.send('/open-found')).gone).toBeNull();
  expect(computer.asked).toEqual([]);
});
it('a second link that fails does not leave the first one open', async () => {
  const { link } = await door();
  const zoe = await new Visitor(freshSetting().setting).send('/connect', { link: writeJoinLink(link) });
  expect(zoe.path).toBe('/trust');
  await zoe.send('/connect', { link: writeJoinLink({ ...link, origin: 'https://127.0.0.1:1' }) });
  expect([zoe.path, (await zoe.go('/trust')).path]).toEqual(['/problem', '/connect']);
});

it('a link that a website handed over is only shown until the person goes on', async () => {
  const { link, seen } = await door();
  const { setting, computer } = freshSetting({ mode: 'app' });
  const zoe = await new Visitor(setting, `sharetable:${writeJoinLink(link)}`).go('/');
  expect([zoe.path, zoe.text.includes(link.origin), zoe.text.includes('sharetable:')]).toEqual(['/connect', true, false]);
  expect([seen, computer.asked]).toEqual([[], []]);
  expect((await zoe.go('/back')).title).toBe('ShareTable');
  const evil = await new Visitor(setting, 'sharetable:"><script>alert(1)</script>').go('/');
  expect(evil.page).not.toContain('<script>alert');
});
