import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** Only the icon depends on it, so nobody waits long. */
const LONGEST_MS = 2000;
let keeper: ChildProcess | null = null;

/**
 * Windows shows our window with the small icon that the browser draws, and enlarges it. `../../windows/WindowIcon.cs` gives it a sharp one, as long as this
 * program runs. `launcher`: lies beside the Node that runs this, also in the folder of the setup. Resolves once a window may be opened.
 */
export function keepIcon(launcher = join(dirname(process.execPath), 'Toastable.exe'), platform: NodeJS.Platform = process.platform): Promise<void> {
  if (platform !== 'win32' || keeper !== null || !existsSync(launcher)) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(done, LONGEST_MS);
    const go = (): void => { clearTimeout(timer); done(); };
    // Its input closes when this program ends, however that happens.
    const program = keeper = spawn(launcher, ['icon'], { cwd: homedir(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    program.on('error', go).on('exit', () => { keeper = null; go(); });
    program.stdin.on('error', () => {});
    program.stdout.once('data', go);
    // It is no reason for this program to stay.
    program.unref();
    for (const pipe of [program.stdin, program.stdout]) (pipe as unknown as { unref(): void }).unref();
  });
}
