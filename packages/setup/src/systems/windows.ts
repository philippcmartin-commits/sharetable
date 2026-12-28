import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { ofTask } from './autostart.ts';
import type { Autostart } from './autostart.ts';
import { escapeXml, isEntryOurs, needNotForeign, plainXml, startAlone } from './system.ts';
import type { System } from './system.ts';

export const inSystem = (program: string): string => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', program);
const account = (): string => `${process.env['USERDOMAIN'] ?? ''}\\${process.env['USERNAME'] ?? ''}`;

/** Without a window. It ends the program when its own input is closed, so only a task may use it: that one has none. */
const hidden = (command: string): string => `--headless "${command}" run`;

export function taskXml(command: string, who: string): string {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Keeps ShareTable running</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${escapeXml(who)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${escapeXml(who)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
    <RestartOnFailure><Interval>PT1M</Interval><Count>10</Count></RestartOnFailure>
  </Settings>
  <Actions Context="Author"><Exec><Command>${escapeXml(inSystem('conhost.exe'))}</Command><Arguments>${escapeXml(hidden(command))}</Arguments></Exec></Actions>
</Task>
`;
}

/** In the old letters of the console, so all others are lost. */
function schtasks(...args: string[]): string {
  const { status, stdout, stderr, error } = spawnSync(inSystem('schtasks.exe'), args, { encoding: 'latin1', windowsHide: true });
  if (status !== 0) throw new Error(`Windows refused the task: ${error?.message ?? (stderr || stdout).trim()}`);
  return stdout.replace(/[^\r\n -~]/g, '?');
}
/** The other way round. null: it starts no ShareTable. */
export function commandInTask(xml: string): string | null {
  const given = /<Arguments>([^<]*)<\/Arguments>/.exec(xml)?.[1];
  return /^--headless "(.*)" run$/.exec(plainXml(given ?? ''))?.[1] ?? null;
}
type Ask = (...args: string[]) => string;
const taskNow = (ask: Ask, name: string): string | null => { try { return ask('/Query', '/TN', name, '/XML'); } catch { return null; } };
const startsTask = (ask: Ask, name: string, command: string): Autostart => { const xml = taskNow(ask, name); return ofTask(xml, xml === null ? null : commandInTask(xml), command); };

/**
 * The version comes from a file, so an update changes nothing here. After the end with 77 (`remove`) it deletes what the running program held,
 * and at last itself: `(goto)` ends the file while its line is still carried out.
 */
const COMMAND_FILE = `@echo off
setlocal DisableDelayedExpansion
set "HERE=%~dp0"
set "VERSION="
set /p VERSION=<"%HERE%current"
"%HERE%versions\\%VERSION%\\node.exe" "%HERE%versions\\%VERSION%\\manage.js" %*
if not "%ERRORLEVEL%"=="77" exit /b %ERRORLEVEL%
cd /d "%SystemRoot%"
rd /s /q "%HERE%versions"
if exist "%HERE%ShareTable.exe" del /q "%HERE%ShareTable.exe"
del /q "%HERE%current" "%HERE%work"
(goto) 2>nul & del /q "%~f0" & rd "%HERE%"
`;

/** `ask`: tests have something in place of `schtasks.exe`. */
export const windowsSystem = (ask: Ask = schtasks): System => ({
  kind: 'windows',
  usual: { program: join(process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'Programs', 'ShareTable'), data: join(homedir(), 'ShareTable data') },
  // Outside of the user's own folder, Windows lets every account read what is new, and often change it. The two numbers are the system itself and the administrators.
  closeToOthers(folder) {
    const { status } = spawnSync(inSystem('icacls.exe'), [folder, '/inheritance:r', '/grant:r', `${account()}:(OI)(CI)F`, '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'], { windowsHide: true, stdio: 'ignore' });
    if (status !== 0) throw new Error('This disk has no rights for single accounts.');
  },
  command: () => COMMAND_FILE.replaceAll('\n', '\r\n'),
  register(name, command) {
    const now = startsTask(ask, name, command);
    needNotForeign(now, name);
    // One that is only switched off keeps whatever else somebody has set in it.
    if (now === 'off') try { ask('/Change', '/TN', name, '/ENABLE'); if (startsTask(ask, name, command) === 'on') return; } catch { /* Then it is made anew. */ }
    const folder = mkdtempSync(join(tmpdir(), 'sharetable-task-'));
    try {
      const file = join(folder, 'task.xml');
      writeFileSync(file, `\ufeff${taskXml(command, account())}`, 'utf16le');
      ask('/Create', '/F', '/TN', name, '/XML', file);
    } finally { rmSync(folder, { recursive: true, force: true }); }
  },
  registeredAt(name) { const xml = taskNow(ask, name); return xml === null ? null : commandInTask(xml); },
  startsItself(name, command) { return startsTask(ask, name, command); },
  switchOff(name) { ask('/Change', '/TN', name, '/DISABLE'); },
  unregister(name, command) { if (!['missing', 'foreign'].includes(startsTask(ask, name, command))) ask('/Delete', '/F', '/TN', name); },
  start(name, command, direct) {
    // Windows doesn't run a task that somebody has switched off. That is about signing in, not about now.
    if (isEntryOurs(startsTask(ask, name, command))) try { ask('/Run', '/TN', name); return; } catch { /* Then without it. */ }
    startAlone(direct, dirname(command));
  },
  // What Node starts either ends with it or has no console, and then each program in it would open a black window. So the first one only hands its hidden console on.
  // A console keeps the folder it began in, so it doesn't begin in the one that goes. The file is found through PATH: no sign in the name of a folder can become a command there.
  async removeLater(command) {
    const shell = inSystem('cmd.exe');
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));
    await once(spawn(shell, ['/d', '/c', 'start', '""', '/b', shell, '/d', '/c', basename(command), 'remove'], {
      cwd: dirname(shell), env: { ...env, PATH: `"${dirname(command)}";${dirname(shell)}` }, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
    }), 'exit');
  },
  hint: 'It starts when you sign in to Windows. Guests of this server need this computer to be on and somebody signed in.',
});
export const windows = windowsSystem();
