import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { packName } from '../../packages/server/src/updates/signed.ts';
import { packed } from '../../packages/setup/src/arriving/pack.ts';
import { readProject, root } from '../files.ts';
import { noteMadeHere } from './madeHere.ts';
import { buildProgram, thisSystem } from './program.ts';
import { buildLinuxSetup, buildMacImage, linuxSetupName } from './unixSetup.ts';
import { buildLauncher, buildWindowsSetup } from './windowsSetup.ts';

const isWindows = process.platform === 'win32';
const INSTALL_WINDOWS = `@echo off
"%~dp0program\\node.exe" "%~dp0program\\manage.js" install %*
set "RESULT=%ERRORLEVEL%"
echo.
if "%TOASTABLE_NO_PAUSE%"=="" pause
exit /b %RESULT%
`.replaceAll('\n', '\r\n');
const INSTALL_UNIX = `#!/bin/sh
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 1
chmod +x "$HERE/program/node"
exec "$HERE/program/node" "$HERE/program/manage.js" install "$@"
`;

const projectVersion = (): string => (JSON.parse(readProject('package.json')) as { version: string }).version;

/** The folder with commands, for servers and for whoever likes them: the program with its own Node. Made on the system it is for, because it takes along the Node that runs this. */
export async function buildRelease(folder: string, version = projectVersion()): Promise<void> {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const program = join(folder, 'program');
  await buildProgram(program, [thisSystem()], version);
  const node = join(program, isWindows ? 'node.exe' : 'node');
  cpSync(process.execPath, node, { dereference: true });
  if (isWindows) buildLauncher(program, version);
  else chmodSync(node, 0o755);
  cpSync(join(root, 'START-HERE.md'), join(folder, 'START-HERE.md'));
  writeFileSync(join(folder, isWindows ? 'install.cmd' : 'install.sh'), isWindows ? INSTALL_WINDOWS : INSTALL_UNIX, { mode: 0o755 });
}

/** One file to double-click, made of the same program (decision 030). Beside the folder. */
function buildSetup(folder: string, version: string): string {
  const program = join(folder, 'program');
  const out = join(dirname(resolve(folder)), { win32: 'Toastable-Setup.exe', darwin: 'Toastable.dmg' }[process.platform as string] ?? linuxSetupName());
  if (isWindows) buildWindowsSetup(program, out, version);
  else if (process.platform === 'darwin') buildMacImage(program, out, version);
  else buildLinuxSetup(program, out);
  return out;
}

/** What an installed Toastable downloads to update itself. `signRelease.ts` signs the packs of all systems together. */
function buildPack(folder: string, version: string): string {
  const out = join(dirname(resolve(folder)), packName(version, thisSystem()));
  const pack = packed(join(folder, 'program'));
  writeFileSync(out, pack);
  noteMadeHere(pack);
  return out;
}

if (import.meta.main) {
  const version = projectVersion();
  const { values } = parseArgs({ options: { out: { type: 'string', default: join(root, `dist/Toastable-${version}-${thisSystem()}`) } } });
  await buildRelease(values.out);
  console.log(`Built in ${values.out}, with Node ${process.versions.node}\nIn one file: ${buildSetup(values.out, version)}\nFor updates by a click: ${buildPack(values.out, version)}`);
}
