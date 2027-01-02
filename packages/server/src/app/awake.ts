import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AwakeState } from '@toastable/shared';

export interface AwakeCommand { file: string; args: readonly string[]; env?: Record<string, string> }
/** What the helper says once the system has agreed. */
const AGREED = 'awake';

/**
 * Keeps the computer from going to sleep by itself while the server runs. A small helper asks the system and waits until its input ends, which also
 * happens when this process dies: nothing is changed in the settings of the computer, and nothing stays behind.
 */
export class Awake {
  readonly #isWanted: () => boolean;
  readonly #command: AwakeCommand | null;
  #helper: ChildProcess | null = null;
  #state: AwakeState = 'off';

  constructor(isWanted: () => boolean, command = commandFor(process.platform)) { this.#isWanted = isWanted; this.#command = command; }
  get state(): AwakeState { return this.#state; }

  /** Call it after the setting changed, and every now and then in case the helper has ended. */
  refresh(): void {
    if (!this.#isWanted()) { this.close(); return; }
    if (this.#helper) return;
    if (!this.#command) { this.#state = 'notPossible'; return; }
    const { file, args, env } = this.#command;
    const helper = this.#helper = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, ...(env ? { env } : {}) });
    if (this.#state !== 'notPossible') this.#state = 'asked';
    const ended = (): void => { if (this.#helper === helper) { this.#helper = null; this.#state = 'notPossible'; } };
    helper.on('error', ended).on('exit', ended);
    helper.stdin.on('error', () => { /* It has ended, which `exit` tells. */ });
    let said = '';
    helper.stdout.on('data', (part: Buffer) => {
      said = (said + part.toString()).slice(-100);
      if (this.#helper === helper && said.includes(AGREED)) this.#state = 'on';
    });
  }
  close(): void {
    const helper = this.#helper;
    this.#helper = null;
    this.#state = 'off';
    helper?.stdin?.end();
    // One that is still starting reads its input late.
    helper?.kill();
  }
}

/** Asks twice, because the second answer is what the first one has set. The state belongs to the thread, so all of it is one script. 2147483649: stay awake until told otherwise, the screen may go off. */
// The module is named with its path. Otherwise PowerShell looks for it among all of the computer, which can take 20 seconds.
const WINDOWS = `$ErrorActionPreference = 'Stop'
$PSModuleAutoLoadingPreference = 'None'
Import-Module ($PSHOME + '\\Modules\\Microsoft.PowerShell.Utility\\Microsoft.PowerShell.Utility.psd1')
Add-Type -Namespace Toastable -Name Power -MemberDefinition ('[System.Runtime.InteropServices.DllImport({0}kernel32.dll{0})] public static extern uint SetThreadExecutionState(uint flags);' -f [char]34)
[void][Toastable.Power]::SetThreadExecutionState(2147483649)
if ([Toastable.Power]::SetThreadExecutionState(2147483649) -ne 2147483649) { exit 1 }
[Console]::Out.Write('${AGREED}')
[Console]::Out.Flush()
[void][Console]::In.ReadToEnd()`;
const WAIT = `echo ${AGREED}; exec cat > /dev/null`;

export function commandFor(platform: NodeJS.Platform): AwakeCommand | null {
  switch (platform) {
    case 'win32': {
      const root = process.env['SystemRoot'] ?? 'C:\\Windows';
      // Windows' own PowerShell by its full path. It compiles one line, for which it needs a folder for temporary files.
      return { file: join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WINDOWS], env: { SystemRoot: root, TEMP: tmpdir(), TMP: tmpdir() } };
    }
    case 'darwin': return { file: '/usr/bin/caffeinate', args: ['-i', '/bin/sh', '-c', WAIT] };
    case 'linux': return { file: '/usr/bin/systemd-inhibit', args: ['--what=sleep', '--who=Toastable', '--why=Others use its tables', '/bin/sh', '-c', WAIT] };
    default: return null;
  }
}
