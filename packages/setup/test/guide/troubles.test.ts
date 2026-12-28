import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { stop } from '../../src/install.ts';
import type { Setting } from '../../src/guide/context.ts';
import { isAddress } from '../../src/serverCommand.ts';
import { COPIES, withApp } from './installed.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

const opened = (place: Setting['place'], door: NonNullable<Setting['place']['state']>['door']): void => { if (place.state) place.state = { ...place.state, door: door ?? null }; };

it('has one button for each trouble, and says before what it does to others', async () => {
  const { app, place, computer } = await withApp();
  await app.go('/troubles');
  const cards = app.page.split('<div class="card">').slice(1).map((card) => card.split('<p><a')[0] ?? '');
  // The report is only offered by a program that knows where it goes.
  expect(cards).toHaveLength(6);
  for (const card of cards) expect(card.match(/<button|class="button"/g)?.length, card).toBe(1);
  expect(cards[0]).toContain('Everybody who works with it is disconnected for a moment');
  await app.send('/downloads');
  expect([app.path, computer.asked]).toEqual(['/troubles', ['folder']]);
  await stop(place);
  await app.go('/troubles');
  expect([app.page.includes('action="restart"'), app.text.includes('It isn’t running')]).toEqual([false, true]);
});
it.each([['missing', 'ShareTable doesn’t find your tables'], ['damaged', 'Your tables are damaged']] as const)('says first of all if the tables are %s, and offers what helps instead of a start', async (lack, title) => {
  const { app, place, data } = await withApp();
  place.copies = COPIES;
  await stop(place);
  if (lack === 'missing') rmSync(data, { recursive: true }); else writeFileSync(join(data, 'sharetable.db'), '');
  await app.go('/home');
  expect([app.text.includes('It can’t start'), app.page.includes('href="repair"'), app.page.includes('href="backup"')]).toEqual([true, true, true]);
  await app.go('/troubles');
  const [first = ''] = app.page.split('<div class="card">').slice(1);
  for (const one of [title, 'href="repair"', 'href="backup"']) expect(first).toContain(one);
  expect(app.page).not.toContain('action="go-on"');
  // The server has said where the last good one is.
  expect((await app.go('/backup')).page).toContain('restore --from &#34;E:\\Backups&#34;');
  // It needs the server, and that would make new tables.
  await app.send('/password', { email: 'zoe@example.org' });
  expect([app.path, app.title, place.isRunning, existsSync(join(data, 'sharetable.db'))]).toEqual(['/problem', title, false, lack === 'damaged']);
});
it('restarts the server, also one that isn’t running', async () => {
  const { app, place } = await withApp();
  const before = place.state?.at;
  await app.send('/restart');
  expect([app.path, place.state?.phase, place.state?.at !== before]).toEqual(['/home', 'running', true]);
  await stop(place);
  await app.send('/restart');
  expect(place.isRunning).toBe(true);
});
it('leads to other browsers, and says what to allow for cookies', async () => {
  const { app, computer, url } = await withApp();
  await app.go('/white-page');
  expect([app.text.includes(`allow this address: ${url}`), app.page.match(/name="browser" value="\w+"/g)?.length]).toEqual([true, 3]);
  await app.send('/open-with', { browser: 'edge' });
  expect([app.path, app.gone, computer.asked]).toEqual(['/opened', `${url}/`, ['tab edge']]);
  for (const browser of ['safari', 'x']) expect((await app.send('/open-with', { browser })).path).toBe('/home');
  expect(computer.asked).toHaveLength(1);
});

it('says why others can’t get in, one thing after the other', async () => {
  const { app, place, computer, url } = await withApp({ answers: { hasOpened: false } });
  expect((await app.go('/kept-out')).text).toContain('only open for this computer');
  opened(place, { port: 4344, link: null });
  await app.go('/kept-out');
  expect(app.text).toContain('page “Network” in ShareTable says why');
  await app.send('/open-page', { page: 'network' });
  expect(app.gone).toBe(`${url}/admin/network`);
  opened(place, { port: 4344, link: 'https://studio-pc:4344/join#1.ab..' });
  await app.go('/kept-out');
  expect([app.page.includes('https://studio-pc:4344/join#1.ab..'), app.page.includes('href="firewall"'), app.text.includes('take your Wi-Fi for a public one'), app.text.includes('localhost')]).toEqual([true, true, true, true]);
  const open = await new Visitor({ ...app.guide.context, computer: { ...computer, hasOpened: () => Promise.resolve(true) } }).go('/kept-out');
  expect([open.page.includes('href="firewall"'), open.text.includes('lets others in, at port 4344')]).toEqual([false, true]);
  await stop(place);
  expect((await app.go('/kept-out')).text).toContain('isn’t running, so nobody gets in');
});
it.each([['mac', undefined, '“node” has to be allowed'], ['linux', 'ufw', 'The firewall ufw is switched on'], ['linux', null, 'No firewall was found that is switched on']] as const)('says for %s with %s what is to do about its firewall, and changes nothing', async (kind, firewallName, words) => {
  const { app, place, computer } = await withApp({ kind, answers: { kind: kind === 'mac' ? 'none' : 'byHand', ...(firewallName === undefined ? {} : { firewallName }) } });
  opened(place, { port: 4344, link: 'https://studio-pc:4344/join#1.ab..' });
  await app.go('/kept-out');
  expect([app.text.includes(words), app.page.includes('id="command"'), computer.asked]).toEqual([true, firewallName === 'ufw', []]);
});
it('Linux without a known firewall: the setup says so, and the app doesn’t go on asking', async () => {
  const { app, place } = await withApp({ kind: 'linux', answers: { kind: 'byHand', firewallName: null } });
  opened(place, { port: 4344, link: 'https://studio-pc:4344/join#1.ab..' });
  expect((await app.go('/home')).text).toContain('may still keep others out');
  expect((await app.go('/firewall-closed')).title).toBe('Look at the firewall');
  await app.send('/firewall', { do: 'done' });
  expect([app.path, app.text.includes('may still keep others out')]).toEqual(['/', false]);
});

it('makes the way to a new password: the server stops for it, and the code never stands on a page or in a command line', async () => {
  const { app, place, computer, url } = await withApp();
  await app.go('/password');
  for (const one of ['An admin who can still sign in', 'disconnected for a moment']) expect(app.text).toContain(one);
  const before = place.state?.at;
  await app.send('/password', { email: ' zoe@example.org ' });
  expect([app.path, app.gone, place.isRunning, place.state?.at !== before]).toEqual(['/opened', `${url}/reset#the-secret-for-a-new-one`, true, true]);
  expect(`${app.page} ${computer.asked.join()} ${computer.tabs.join()}`).not.toContain('the-secret');
});
it('says when no account has this address, and lets nothing through that isn’t one', async () => {
  const { app, place, computer } = await withApp();
  await app.send('/password', { email: 'nobody@example.org' });
  expect([app.path, app.text.includes('No account that may sign in has this address'), place.isRunning]).toEqual(['/password-unknown', true, true]);
  const { at } = place.state ?? {};
  await app.send('/password', { email: '--data=x@y' });
  expect([app.text.includes('not an email address'), app.page.includes('value="--data=x@y"'), place.state?.at, computer.asked]).toEqual([true, true, at, []]);
  expect(['zoe@example.org', '-x@y', 'a b@c', 'a@b@c', '', `${'x'.repeat(250)}@y.org`].map(isAddress)).toEqual([true, false, false, false, false, false]);
});
it('has none of these pages where nothing is installed', async () => {
  const { setting } = freshSetting({ mode: 'app', computer: madeUpComputer() });
  const app = new Visitor(setting);
  for (const path of ['/copies', '/troubles', '/white-page', '/kept-out', '/password', '/password-unknown', '/always-on']) expect([path, (await app.go(path)).path]).toEqual([path, '/home']);
  for (const path of ['/restart', '/password', '/open-with', '/open-page']) expect([path, (await app.send(path, { email: 'a@b', browser: 'edge', page: 'users' })).path]).toEqual([path, '/home']);
});
