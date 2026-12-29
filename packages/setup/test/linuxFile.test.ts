import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { linuxSetup } from '../../../tools/build/unixSetup.ts';
import { folder } from './world.ts';

/** On Windows that is the one of Git, if it is there. */
const hasShell = spawnSync('sh', ['-c', 'command -v tar mktemp id tail']).status === 0;
const isRoot = process.getuid?.() === 0;

/** Relative paths all through, because the shell of Git writes `C:` in another way. */
function made(node: string) {
  const here = folder();
  mkdirSync(join(here, 'program'));
  mkdirSync(join(here, 'temp'));
  writeFileSync(join(here, 'program', 'node'), `#!/bin/sh\n[ "$1" = --version ] && exit 0\n${node}\n`);
  chmodSync(join(here, 'program', 'node'), 0o755);
  writeFileSync(join(here, 'program', 'manage.js'), '');
  const { stdout, status } = spawnSync('sh', ['-c', 'tar -czf - -C program .'], { cwd: here, maxBuffer: 10 ** 7 });
  expect(status).toBe(0);
  const start = (file: Buffer, given = ['--rehearse', 'a "b" $HOME']) => {
    writeFileSync(join(here, 'setup.run'), file);
    return spawnSync('sh', ['setup.run', ...given], { cwd: here, encoding: 'utf8', env: { ...process.env, TMPDIR: 'temp', NODE_OPTIONS: '--require evil.js' } });
  };
  return { here, packed: stdout, start };
}

it.runIf(hasShell && !isRoot)('Toastable-Setup.run unpacks, hands everything on, cleans up, and says how it went', () => {
  const { here, packed, start } = made('printf "%s|" "$@" "$NODE_OPTIONS" "$(ls temp)" > said; exit 7');
  const { status, stderr } = start(linuxSetup(packed));
  expect([status, stderr]).toEqual([7, '']);
  const [manage = '', ...rest] = readFileSync(join(here, 'said'), 'utf8').split('|');
  const name = /(?:^|\/)temp\/(toastable-setup\.\w{12})\/manage\.js$/.exec(manage)?.[1];
  expect(rest).toEqual(['guide', '--rehearse', 'a "b" $HOME', '', name, '']);
  expect(readdirSync(join(here, 'temp'))).toEqual([]);
});
it.runIf(hasShell && !isRoot)('Toastable-Setup.run says when it is not whole', () => {
  const { here, packed, start } = made('echo ran > said');
  const { status, stderr } = start(linuxSetup(packed.subarray(0, 60)));
  expect([status, stderr.includes('download it again'), existsSync(join(here, 'said')), readdirSync(join(here, 'temp'))]).toEqual([1, true, false, []]);
});
it.runIf(hasShell && !isRoot)('Toastable-Setup.run says which file fits, on a computer with another kind of processor', () => {
  const { here, packed, start } = made('echo ran > said');
  const { status, stderr } = start(linuxSetup(packed, process.arch === 'arm64' ? 'x64' : 'arm64'));
  expect([status, stderr.includes('Toastable-Setup-arm64.run for arm64'), existsSync(join(here, 'said'))]).toEqual([1, true, false]);
});
it.runIf(hasShell && !isRoot)('Toastable-Setup.run opens no window for a server', () => {
  const { here, packed, start } = made('shift; printf "%s|" "$@" > said');
  expect(start(linuxSetup(packed), ['server', 'tables.example.com', '--yes']).status).toBe(0);
  expect(readFileSync(join(here, 'said'), 'utf8')).toBe('server|tables.example.com|--yes|');
});
