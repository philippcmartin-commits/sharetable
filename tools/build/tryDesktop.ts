import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { stop } from '../../packages/setup/src/install.ts';
import { Place } from '../../packages/setup/src/place.ts';
import { linuxComputer, macComputer } from '../../packages/setup/src/systems/unixComputer.ts';
import { linux, mac } from '../../packages/setup/src/systems/unix.ts';
import { windows } from '../../packages/setup/src/systems/windows.ts';
import { windowsComputer } from '../../packages/setup/src/systems/windowsComputer.ts';
import { freePort } from '../browser/launch.ts';

/**
 * Installs the folder that `release.ts` made, switches the start with the computer off and on while the server runs, and puts the icon on the real desktop:
 * `node tools/build/tryDesktop.ts release`. It changes the computer it runs on, so it only runs on one of GitHub. Never tried before that runs.
 */
if (process.env['GITHUB_ACTIONS'] !== 'true') throw new Error('This changes the computer. It only runs on a computer of GitHub');
const [given] = process.argv.slice(2);
if (given === undefined) throw new Error('Say which folder: node tools/build/tryDesktop.ts <folder>');

const NAME = 'ShareTableTry';
const [system, computer] = process.platform === 'win32' ? [windows, windowsComputer()] : process.platform === 'darwin' ? [mac, macComputer()] : [linux, linuxComputer()];
const here = mkdtempSync(join(tmpdir(), 'sharetable-desktop-'));
const [place, data, port] = [new Place(join(here, 'program')), join(here, 'data'), await freePort()];
const program = join(resolve(given), 'program');
const manage = (...args: string[]): void => {
  const { status, stdout, stderr } = spawnSync(join(program, process.platform === 'win32' ? 'node.exe' : 'node'), [join(program, 'manage.js'), ...args, '--to', place.folder, '--name', NAME], { encoding: 'utf8' });
  console.log(`> ${args.join(' ')}\n${stdout}${stderr}`);
  assert.equal(status, 0, args.join(' '));
};
const answers = async (): Promise<boolean> => (await fetch(`http://localhost:${port}/api/v1/setup`)).ok;

if (process.platform === 'linux') {
  spawnSync('sudo', ['loginctl', 'enable-linger', userInfo().username], { stdio: 'inherit' });
  process.env['XDG_RUNTIME_DIR'] ??= `/run/user/${userInfo().uid}`;
}
try {
  manage('install', '--data', data, '--port', String(port));
  const starts = (): string => system.startsItself(NAME, place.command);
  const since = place.state?.at;
  assert.equal(starts(), 'on');
  for (const [act, wanted] of [[() => { system.switchOff(NAME); }, 'off'], [() => { system.register(NAME, place.command); }, 'on']] as const) {
    act();
    assert.equal(starts(), wanted);
    // Long enough to see that the system doesn't end it a moment later.
    await new Promise((done) => { setTimeout(done, 5000); });
    assert.deepEqual([await answers(), place.isRunning, place.state?.at], [true, true, since], `Switched ${wanted}: what runs goes on`);
  }
  console.log('The start with the computer: switched off and on, the server never noticed');

  const hasDesktop = computer.desktop === 'icon' && (process.platform === 'win32' || existsSync(join(userInfo().homedir, 'Desktop')));
  if (hasDesktop) {
    await computer.addToDesktop(place);
    assert.equal(await computer.hasDesktopIcon(place), true, 'The icon is on the desktop');
    await computer.removeFromDesktop(place);
    assert.equal(await computer.hasDesktopIcon(place), false, 'The icon is gone');
    await computer.addToDesktop(place);
  } else console.log('No icon here: a Mac has the Dock, and this Linux has no desktop');
  system.switchOff(NAME);
  manage('repair');
  assert.equal(starts(), 'off', 'A repair leaves it switched off');
  assert.equal(spawnSync(`"${place.command}" remove`, { shell: true, stdio: 'inherit' }).status, 0, 'It is removed');
  assert.equal(await computer.hasDesktopIcon(place), false, 'Removing takes the icon away');
  if (hasDesktop) console.log('The icon on the desktop: made and taken away');
  assert(existsSync(join(data, 'sharetable.db')), 'The tables stay');
} finally {
  // What fails here must not hide what failed above.
  try {
    if (system.startsItself(NAME, place.command) !== 'missing') system.unregister(NAME, place.command);
    await stop(place);
    rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  } catch (error) { console.error('Cleaning up:', error); }
}
