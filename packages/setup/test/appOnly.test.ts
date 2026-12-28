import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { linkFrom, openApp, openElsewhere } from '../src/app/open.ts';
import { Known } from '../src/app/known.ts';
import type { Setting } from '../src/guide/context.ts';
import { install, installApp, remove, stop, update } from '../src/install.ts';
import type { Job } from '../src/install.ts';
import { freshSetting, madeUpComputer } from './guide/world.ts';
import { folder, madeUpSystem, newPlace, release } from './world.ts';
import type { Behaviour } from './world.ts';

function withApp() {
  const { place, settings } = newPlace();
  const system = madeUpSystem(place);
  const made = (version: string, behaviour: Behaviour = 'good'): string => { const from = release(version, behaviour); writeFileSync(join(from, 'ShareTable.exe'), `launcher ${version}`); return from; };
  const job = (version: string, behaviour?: Behaviour): Job => ({ place, system, release: made(version, behaviour), say: () => {}, warn: () => {} });
  return { place, system, settings: { ...settings, port: 4392 }, job };
}

it('installs the app without a server, takes a newer one, and goes away again', async () => {
  const { place, system, job } = withApp();
  await installApp(job('1.0.0'));
  expect([place.hasAppOnly, place.isInstalled, place.current, readFileSync(place.launcher, 'utf8'), system.registered, place.isRunning]).toEqual([true, false, '1.0.0', 'launcher 1.0.0', [], false]);
  await installApp(job('1.1.0'));
  expect([place.current, readdirSync(place.versions), readFileSync(place.launcher, 'utf8')]).toEqual(['1.1.0', ['1.1.0'], 'launcher 1.1.0']);
  await installApp(job('1.0.5'));
  expect(place.current).toBe('1.1.0');
  await remove(place, system);
  place.dropRest();
  expect(readdirSync(place.folder).filter((name) => !name.startsWith('work'))).toEqual([]);
});
it('leaves a folder with other things alone, and a ShareTable that is installed', async () => {
  const strange = withApp();
  mkdirSync(strange.place.folder);
  writeFileSync(join(strange.place.folder, 'letter.txt'), 'mine');
  await expect(installApp(strange.job('1.0.0'))).rejects.toMatchObject({ why: 'folderNotEmpty' });
  expect(readFileSync(join(strange.place.folder, 'letter.txt'), 'utf8')).toBe('mine');
  const { place, job, settings } = withApp();
  await install(job('1.0.0'), settings, { autostart: true });
  await installApp(job('2.0.0'));
  expect(place.current).toBe('1.0.0');
  await stop(place);
});
it('closes the window of the app before an update, because it runs out of that folder', async () => {
  const { place, job, settings } = withApp();
  await install(job('1.0.0'), settings, { autostart: true });
  const lock = place.lockWindow();
  expect(place.isWindowOpen).toBe(true);
  let wasAsked = false;
  const app = setInterval(() => { if (!wasAsked && place.windowAsked('close') !== null) { wasAsked = true; lock?.release(); } }, 20);
  try { await update(job('1.1.0')); } finally { clearInterval(app); }
  expect([wasAsked, place.isWindowOpen, place.current]).toEqual([true, false, '1.1.0']);
  await stop(place);
});

it('there is one app: a second start only brings the first one back, with its link', async () => {
  const { setting, place } = freshSetting();
  const computer = madeUpComputer();
  const app: Setting = { ...setting, computer, known: new Known(join(folder(), 'app')) };
  const said: string[] = [];
  const first = openApp(app, '', (line) => { said.push(line); });
  const windows = async (count: number): Promise<string> => { for (;;) { const shown = computer.asked.filter((one) => one.startsWith('window ')); if (shown.length >= count) return shown.at(-1)?.slice(7) ?? ''; await new Promise((done) => { setTimeout(done, 20); }); } };
  const entrance = await windows(1);
  expect(await (await fetch(entrance)).text()).toContain('<h1>');
  expect(await openApp(app, 'sharetable:https://studio.local:4343/join#x', () => {})).toBe(true);
  const again = await windows(2);
  expect(again).not.toBe(entrance);
  const page = await fetch(again);
  expect(await page.text()).toContain('https://studio.local:4343/join#x');
  // The page stays open, which is how the app knows that somebody sees it.
  const live = new AbortController();
  await fetch(new URL('live?on=connect', page.url), { signal: live.signal });
  while (said.length === 0) await new Promise((done) => { setTimeout(done, 20); });
  expect(said).toEqual(['The window is open']);
  place.askWindow('close');
  live.abort();
  expect(await first).toBe(true);
  expect([place.isWindowOpen, existsSync(join(place.folder, 'window-show'))]).toEqual([false, false]);
});
it('takes the place of an app that is just closing and hears nothing any more', async () => {
  const { setting, place } = freshSetting();
  const computer = madeUpComputer();
  const closing = place.lockWindow();
  const second = openApp({ ...setting, computer }, 'sharetable:https://studio.local:4343/join#x', () => {});
  while (!place.isWindowAsked('show')) await new Promise((done) => { setTimeout(done, 10); });
  expect(computer.asked).toEqual([]);
  closing?.release();
  while (computer.asked.length === 0) await new Promise((done) => { setTimeout(done, 20); });
  expect(await (await fetch(computer.asked[0]?.slice(7) ?? '')).text()).toContain('https://studio.local:4343/join#x');
  expect(place.isWindowAsked('show')).toBe(false);
  place.askWindow('close');
  await second;
});
it('hands a link on where no other program can read it', async () => {
  const here = folder();
  writeFileSync(join(here, 'manage.mjs'), `import { writeFileSync, renameSync } from 'node:fs'; import { text } from 'node:stream/consumers';
const note = import.meta.dirname + '/note'; writeFileSync(note + '.new', JSON.stringify([process.argv.slice(2), await text(process.stdin)])); renameSync(note + '.new', note);`);
  await openElsewhere('sharetable:https://studio.local/join#1.ä "secret"', join(here, 'manage.mjs'));
  while (!existsSync(join(here, 'note'))) await new Promise((done) => { setTimeout(done, 20); });
  expect(JSON.parse(readFileSync(join(here, 'note'), 'utf8'))).toEqual([['open', '--link'], 'sharetable:https://studio.local/join#1.ä "secret"']);
  const input = async function* (...parts: string[]) { yield* parts; };
  expect([await linkFrom(input('a', 'b')), await linkFrom(input('x'.repeat(20_000)))]).toEqual(['ab', '']);
});
