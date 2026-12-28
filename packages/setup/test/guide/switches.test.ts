import { userInfo } from 'node:os';
import { expect, it } from 'vitest';
import { stop } from '../../src/install.ts';
import type { System } from '../../src/systems/system.ts';
import { release } from '../world.ts';
import { withApp } from './installed.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

const isOn = ({ page }: Visitor, name: string): string | undefined => new RegExp(`action="${name}"><button[^>]*role="switch" aria-checked="(\\w+)"`).exec(page)?.[1];

it.each(['me', 'others', 'always'])('the setup offers both boxes, checked, for a computer of the kind "%s"', async (use) => {
  const zoe = await new Visitor(freshSetting().setting).send('/computer', { use });
  for (const name of ['autostart', 'desktop']) expect(zoe.page).toMatch(new RegExp(`type="checkbox" name="${name}" value="yes" checked`));
  expect(zoe.text.includes('not already when the computer is switched on')).toBe(use === 'always');
});
it('does what the boxes say, and keeps them when something else has to be typed again', async () => {
  const both = await withApp();
  expect([both.system.registered, both.asked.slice(0, 2), both.known.desktop, isOn(both.app, 'autostart'), isOn(both.app, 'desktop')]).toEqual([['Test'], ['icon', 'menu'], true, 'true', 'true']);
  const none = await withApp({ chosen: {} });
  expect([none.system.registered, none.asked.includes('icon'), none.known.desktop, none.place.isRunning, isOn(none.app, 'autostart'), isOn(none.app, 'desktop')]).toEqual([[], false, false, true, 'false', 'false']);
  const zoe = await new Visitor(freshSetting().setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: 'nowhere', desktop: 'yes' });
  expect([/name="autostart" value="yes" checked/.test(zoe.page), /name="desktop" value="yes" checked/.test(zoe.page)]).toEqual([false, true]);
});
it('a desktop that refuses stops nothing: it is said, and the rest is there', async () => {
  const { setup, place, known, app } = await withApp({ answers: { desktop: 'refused' } });
  expect([setup.path, setup.text.includes('It isn’t on the desktop'), place.isRunning, known.desktop]).toEqual(['/not-all', true, true, true]);
  await app.send('/desktop', { on: 'yes' });
  expect([isOn(app, 'desktop'), app.text.includes('The desktop is locked')]).toEqual(['false', true]);
});

it('the switch for the start shows how it is, and what runs goes on', async () => {
  const { app, system, place } = await withApp();
  const before = place.state?.at;
  await app.send('/autostart', { on: 'no' });
  expect([isOn(app, 'autostart'), system.off.has('Test'), place.isRunning, place.state?.at]).toEqual(['false', true, true, before]);
  for (const one of ['nobody can work with ShareTable', 'Automations and backups wait']) expect(app.text).toContain(one);
  await app.send('/autostart', { on: 'yes' });
  expect([isOn(app, 'autostart'), system.off.size, system.registered, place.state?.at]).toEqual(['true', 0, ['Test'], before]);
  // Somebody has switched it off in the settings of the system.
  system.switchOff('Test');
  expect(isOn(await app.go('/home'), 'autostart')).toBe('false');
});
it('goes back and says why, if the computer refuses or only seems to do it', async () => {
  const { app, system } = await withApp();
  const switchOff = system.switchOff.bind(system);
  system.switchOff = () => { throw new Error('Access is denied'); };
  await app.send('/autostart', { on: 'no' });
  expect([isOn(app, 'autostart'), app.page.includes('role="alert"'), app.text.includes('Access is denied'), app.text.includes('It is as before')]).toEqual(['true', true, true, true]);
  system.switchOff = () => {};
  await app.send('/autostart', { on: 'no' });
  expect([isOn(app, 'autostart'), app.text.includes('nothing has changed')]).toEqual(['true', true]);
  system.switchOff = switchOff;
  await app.send('/autostart', { on: 'no' });
  system.registeredAt = () => 'C:\\another\\ShareTable?.cmd';
  await app.send('/autostart', { on: 'yes' });
  expect([isOn(app, 'autostart'), system.off.has('Test'), app.text.includes('Another ShareTable is started under the same name')]).toEqual(['false', true, true]);
});
it('has no switch for what somebody else starts under its name: it says so, here and where something isn’t right, and changes nothing', async () => {
  const { app, system } = await withApp();
  const changed: string[] = [];
  Object.assign(system, { startsItself: () => 'foreign', registeredAt: () => null, register: () => { changed.push('on'); }, switchOff: () => { changed.push('off'); } } satisfies Partial<System>);
  for (const on of ['yes', 'no']) {
    await app.send('/autostart', { on });
    expect([isOn(app, 'autostart'), app.text.includes('this computer starts something else'), app.text.includes('It is as before')]).toEqual([undefined, true, on === 'yes']);
  }
  await app.go('/troubles');
  expect([app.text.includes('this computer starts something else'), app.page.includes('action="autostart"'), changed]).toEqual([true, false, []]);
});
it('starts it again if the system has ended it while it was switched', async () => {
  const { app, system, place } = await withApp();
  const switchOff = system.switchOff.bind(system);
  system.switchOff = (name) => { switchOff(name); place.askToStop(); };
  // The end takes a moment, as with a real one.
  const before = place.state?.at;
  await app.send('/autostart', { on: 'no' });
  expect([place.isRunning, place.state?.phase, place.state?.at !== before, isOn(app, 'autostart')]).toEqual([true, 'running', true, 'false']);
});

it('puts the icon on the desktop and takes it away; a repair puts back only one that was wanted', async () => {
  const { app, computer, known, setting, place } = await withApp({ chosen: {} });
  await app.send('/desktop', { on: 'yes' });
  expect([isOn(app, 'desktop'), known.desktop]).toEqual(['true', true]);
  await computer.removeFromDesktop(place);
  // The app says how it is, not what was wished.
  expect(isOn(await app.go('/home'), 'desktop')).toBe('false');
  const setup = await new Visitor(setting).send('/repair');
  expect([setup.path, setup.text.includes('ShareTable is on the desktop'), await computer.hasDesktopIcon(place)]).toEqual(['/repaired', true, true]);
  await app.send('/desktop', { on: 'no' });
  await setup.send('/repair');
  expect([known.desktop, setup.text.includes('desktop'), await computer.hasDesktopIcon(place)]).toEqual([false, false, false]);
});
it('an update keeps both as somebody has chosen them', async () => {
  const { app, setting, system, computer, place } = await withApp();
  await app.send('/autostart', { on: 'no' });
  await app.send('/desktop', { on: 'no' });
  await new Visitor({ ...setting, release: release('1.1.0', 'quiet') }).send('/update');
  expect([place.current, system.startsItself('Test', place.command), await computer.hasDesktopIcon(place)]).toEqual(['1.1.0', 'off', false]);
});
it('a Mac has the Dock: nothing is put there, but the way is shown', async () => {
  const fresh = await new Visitor({ ...freshSetting().setting, computer: madeUpComputer({ desktop: 'dock' }) }).send('/computer', { use: 'me' });
  expect([fresh.page.includes('name="desktop"'), fresh.text.includes('Dock')]).toEqual([false, true]);
  const { app, asked, computer, known } = await withApp({ kind: 'mac', answers: { desktop: 'dock' } });
  expect([asked.includes('icon'), isOn(app, 'desktop'), app.text.includes('Only you can put it there')]).toEqual([false, undefined, true]);
  await app.send('/desktop');
  expect([app.path, computer.asked, known.desktop]).toEqual(['/home', ['icon'], false]);
  expect((await app.go('/remove')).text).toContain('pull it out there yourself');
});
it.each([['windows', 'Task Scheduler'], ['mac', 'FileVault'], ['linux', `loginctl enable-linger ${userInfo().username}`]] as const satisfies readonly (readonly [System['kind'], string])[])('says on %s what helps if the computer is always on', async (kind, words) => {
  const { app } = await withApp({ kind });
  await app.go('/always-on');
  expect([app.text.includes(words), app.text.includes('not already when the computer is switched on')]).toEqual([true, true]);
});
it('does nothing on a computer where nothing is installed, or without a clear wish', async () => {
  const { setting, computer } = freshSetting({ mode: 'app' });
  const app = new Visitor(setting);
  for (const path of ['/autostart', '/desktop']) expect((await app.send(path, { on: 'yes' })).path).toBe('/home');
  expect(computer.asked).toEqual([]);
  const there = await withApp();
  await there.app.send('/autostart');
  expect([there.system.off.size, there.app.path]).toEqual([0, '/home']);
  await stop(there.place);
});
