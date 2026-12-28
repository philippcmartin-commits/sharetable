import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { freePort } from '../browser/launch.ts';

/**
 * Installs the folder that `release.ts` made, damages it, and repairs it, with the real systemd or launchd and the real menu: `node tools/build/tryRepair.ts release`.
 * It changes the computer it runs on, so it only runs on one of GitHub. Never tried before that runs. What it decides is tested on every computer (`packages/setup/test`).
 */
if (process.env['GITHUB_ACTIONS'] !== 'true' || process.platform === 'win32') throw new Error('This changes the computer. It only runs on a Linux or Mac of GitHub');
const [given] = process.argv.slice(2);
if (given === undefined) throw new Error('Say which folder: node tools/build/tryRepair.ts <folder>');

const isMac = process.platform === 'darwin';
const NAME = 'ShareTableTry';
const here = mkdtempSync(join(tmpdir(), 'sharetable-repair-'));
const [place, data] = [join(here, 'program'), join(here, 'data')];
const units = join(homedir(), '.config', 'systemd', 'user');
const entry = isMac ? join(homedir(), 'Library', 'LaunchAgents', `local.${NAME.toLowerCase()}.plist`) : join(units, `${NAME.toLowerCase()}.service`);
const menu = isMac ? join(homedir(), 'Applications', 'ShareTable.app', 'Contents', 'MacOS', 'ShareTable') : join(homedir(), '.local', 'share', 'applications', 'sharetable.desktop');
const port = await freePort();

const run = (program: string, ...args: string[]): string => {
  const { status, stdout, stderr } = spawnSync(program, args, { encoding: 'utf8' });
  console.log(`> ${args.join(' ')}\n${stdout}${stderr}`);
  assert.equal(status, 0, `${program} ${args.join(' ')}`);
  return stdout;
};
const manage = (...args: string[]): string => run(join(resolve(given), 'program', 'node'), join(resolve(given), 'program', 'manage.js'), ...args, '--to', place, '--name', NAME);

// systemd keeps programs of an account that isn't signed in at a screen only if it is told to.
if (!isMac) {
  spawnSync('sudo', ['loginctl', 'enable-linger', userInfo().username], { stdio: 'inherit' });
  process.env['XDG_RUNTIME_DIR'] ??= `/run/user/${userInfo().uid}`;
}
try {
  manage('install', '--data', data, '--port', String(port));
  assert(existsSync(entry), 'It starts by itself');
  const command = join(place, 'sharetable');
  run(command, 'stop');

  const [version = ''] = readdirSync(join(place, 'versions'));
  for (const file of [join(place, 'versions', version, 'server.js'), join(place, 'current'), command]) rmSync(file);
  rmSync(menu, { force: true });
  // Still switched on, but what it would start is lost.
  if (isMac) writeFileSync(entry, 'damaged'); else rmSync(entry);
  const said = manage('repair');
  assert.match(said, /the program files, what starts it, which version runs/);
  assert.deepEqual([existsSync(entry), existsSync(menu), (statSync(command).mode & 0o111) !== 0], [true, true, true], 'What the system knows is back');
  assert.equal((await fetch(`http://localhost:${port}/api/v1/setup`)).status, 200);

  // Switched off by a person: that stays so, and it is started all the same.
  if (isMac) run('launchctl', 'disable', `gui/${userInfo().uid}/local.${NAME.toLowerCase()}`); else run('systemctl', '--user', 'disable', `${NAME.toLowerCase()}.service`);
  assert.match(manage('repair'), /doesn't start by itself/);
  assert.equal((await fetch(`http://localhost:${port}/api/v1/setup`)).status, 200);
  run(command, 'remove');
  assert(existsSync(join(data, 'sharetable.db')), 'The tables stay');
} finally { rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); }
