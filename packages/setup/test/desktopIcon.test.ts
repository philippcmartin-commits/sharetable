import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Place } from '../src/place.ts';
import type { Run } from '../src/systems/run.ts';
import { desktopFile, linuxComputer, macComputer } from '../src/systems/unixComputer.ts';
import { windowsComputer } from '../src/systems/windowsComputer.ts';
import { folder } from './world.ts';

/** `answers`: what a program of the system says, by its first words. Nothing runs. */
function computerWith(answers: Record<string, string | number> = {}) {
  const ran: string[][] = [];
  const run: Run = (program, args) => {
    const name = program.replace(/^.*[\\/]/, '');
    ran.push([name, ...args]);
    const answer = answers[`${name} ${args[0] ?? ''}`] ?? answers[name] ?? '';
    return Promise.resolve(typeof answer === 'number' ? { code: answer, said: '' } : { code: 0, said: answer });
  };
  return { run, ran };
}
function world() {
  const here = folder();
  const [desktop, home, program] = [join(here, 'OneDrive', 'Schreibtisch ä'), join(here, 'home'), join(here, 'program')];
  for (const one of [desktop, home, program]) mkdirSync(one, { recursive: true });
  return { here, desktop, home, place: new Place(program), other: new Place(join(here, 'other')) };
}

it('Windows: the small program says where the desktop is and makes the icon; only the one that leads here counts as ours', async () => {
  const { desktop, place } = world();
  writeFileSync(place.launcher, '');
  const { run, ran } = computerWith({ 'ShareTable.exe desktop': desktop });
  const computer = windowsComputer(run);
  const icon = join(desktop, 'ShareTable.lnk');
  await computer.addToDesktop(place);
  expect(ran).toEqual([['ShareTable.exe', 'desktop'], ['ShareTable.exe', 'link', icon]]);
  expect([computer.desktop, await computer.hasDesktopIcon(place)]).toEqual(['icon', false]);
  const leadingTo = (path: string): void => { writeFileSync(icon, Buffer.concat([Buffer.from([76, 0, 0, path.length, 0]), Buffer.from(path, 'utf16le'), Buffer.from([0])])); };
  leadingTo(`${place.folder} 2`);
  await computer.removeFromDesktop(place);
  expect([await computer.hasDesktopIcon(place), existsSync(icon)]).toEqual([false, true]);
  leadingTo(place.folder);
  expect(await computer.hasDesktopIcon(place)).toBe(true);
  await computer.removeFromDesktop(place);
  expect(existsSync(icon)).toBe(false);
});
it('Windows: without an answer about the desktop nothing is written anywhere', async () => {
  const { place } = world();
  const without = computerWith();
  expect([await windowsComputer(without.run).hasDesktopIcon(place), without.ran]).toEqual([false, []]);
  writeFileSync(place.launcher, '');
  for (const answer of [1, '', 'Desktop']) {
    const { run, ran } = computerWith({ 'ShareTable.exe desktop': answer });
    await expect(windowsComputer(run).addToDesktop(place)).rejects.toThrow('where the desktop is');
    await windowsComputer(run).removeFromDesktop(place);
    expect(ran.every(([, what]) => what === 'desktop')).toBe(true);
  }
});
it('Linux: the icon goes where the system says the desktop is, with the mark that GNOME asks for, and only ours comes away', async () => {
  const { desktop, home, place, other } = world();
  const { run, ran } = computerWith({ 'xdg-user-dir': desktop });
  const computer = linuxComputer(run, home);
  const icon = join(desktop, 'sharetable.desktop');
  await computer.addToDesktop(place);
  expect([readFileSync(icon, 'utf8'), ran.at(-1)]).toEqual([desktopFile(place), ['gio', 'set', icon, 'metadata::trusted', 'true']]);
  expect([computer.desktop, await computer.hasDesktopIcon(place), await computer.hasDesktopIcon(other)]).toEqual(['icon', true, false]);
  await computer.removeFromDesktop(other);
  expect(existsSync(icon)).toBe(true);
  await computer.removeFromDesktop(place);
  expect(existsSync(icon)).toBe(false);
});
it('Linux: takes the usual folder if the system doesn’t know, and says so if there is no desktop at all', async () => {
  const { home, place } = world();
  const silent = linuxComputer(computerWith({ 'xdg-user-dir': -1, gio: -1 }).run, home);
  await expect(silent.addToDesktop(place)).rejects.toThrow('no folder for a desktop');
  expect(await silent.hasDesktopIcon(place)).toBe(false);
  mkdirSync(join(home, 'Desktop'));
  // Also without `gio`: other desktops don't need the mark.
  await silent.addToDesktop(place);
  expect(existsSync(join(home, 'Desktop', 'sharetable.desktop'))).toBe(true);
  // Whoever has switched the desktop off gets their home folder as an answer. Nothing of us belongs there.
  await expect(linuxComputer(computerWith({ 'xdg-user-dir': home }).run, home).addToDesktop(place)).rejects.toThrow('no folder for a desktop');
  expect(existsSync(join(home, 'sharetable.desktop'))).toBe(false);
});
it('Mac: has the Dock, where only the person can put something', async () => {
  const { home, place } = world();
  const { run, ran } = computerWith();
  const computer = macComputer(run, home);
  await computer.removeFromDesktop(place);
  expect([computer.desktop, await computer.hasDesktopIcon(place), ran]).toEqual(['dock', false, []]);
});

it('Linux: finds the firewall that is switched on, without being an administrator, and says what to type for it', async () => {
  const etc = folder();
  const { home } = world();
  const asking = (firewalld: number) => { const { run, ran } = computerWith({ systemctl: firewalld }); return { ran, computer: linuxComputer(run, home, etc) }; };
  const none = asking(3);
  expect([await none.computer.firewallByHand(4343), none.ran]).toEqual([{ name: null, open: '', close: '' }, [['systemctl', 'is-active', '--quiet', 'firewalld']]]);
  const red = await asking(0).computer.firewallByHand(4343);
  expect([red.name, red.open, red.close.includes('--remove-port=4343/tcp')]).toEqual(['firewalld', 'sudo firewall-cmd --permanent --add-port=4343/tcp && sudo firewall-cmd --reload', true]);
  mkdirSync(join(etc, 'ufw'));
  const settings = join(etc, 'ufw', 'ufw.conf');
  writeFileSync(settings, '# ENABLED=yes\nENABLED=no\n');
  expect((await asking(3).computer.firewallByHand(4343)).name).toBeNull();
  writeFileSync(settings, '# ufw\nENABLED=yes\nLOGLEVEL=low\n');
  expect(await asking(3).computer.firewallByHand(4343)).toEqual({ name: 'ufw', open: 'sudo ufw allow 4343/tcp', close: 'sudo ufw delete allow 4343/tcp' });
  await expect(asking(3).computer.firewallByHand(80)).rejects.toThrow('not a port');
});
