import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { alone, startAndWait, stop } from './install.ts';
import type { Job } from './install.ts';
import type { Place } from './place.ts';
import { lackOf, lostTables } from './tables.ts';

/** Some commands of the server need the data folder for themselves. Whoever works with ShareTable is disconnected meanwhile. */
export const whileStopped = <T>({ place, system }: Pick<Job, 'place' | 'system'>, work: () => T | Promise<T>): Promise<T> => alone(place, async () => {
  // Such a command would make new tables where there are none.
  const lack = lackOf(place);
  if (lack !== null) throw lostTables(place.settings.data, lack);
  const wasRunning = place.isRunning;
  if (wasRunning) await stop(place);
  try { return await work(); } finally { if (wasRunning) await startAndWait({ place, system }); }
});
export const restart = ({ place, system }: Pick<Job, 'place' | 'system'>): Promise<unknown> => alone(place, async () => { await stop(place); return startAndWait({ place, system }); });

/** Such a command, with what it says. */
function ask(place: Place, ...words: string[]): Promise<{ code: number | null; said: string; problem: string }> {
  const version = place.current ?? '';
  const { data, keyFile } = place.settings;
  return new Promise((done, failed) => {
    const child = spawn(place.node(version), ['--disable-warning=ExperimentalWarning', join(place.version(version), 'server.js'), ...words, '--data', data], {
      cwd: place.folder, env: { ...process.env, ...(keyFile ? { SHARETABLE_KEY_FILE: keyFile } : {}) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let [said, problem] = ['', ''];
    child.stdout.on('data', (part: Buffer) => { said += String(part); });
    child.stderr.on('data', (part: Buffer) => { problem += String(part); });
    child.on('error', failed);
    child.on('close', (code) => { done({ code, said: said.trim(), problem: problem.trim() }); });
  });
}
/** Nothing that could be taken for an option of the command. */
export const isAddress = (text: string): boolean => text.length <= 254 && /^[^\s@-][^\s@]*@[^\s@]+$/.test(text);
/** Whoever may start this can read the whole data folder anyway. null: no active account has this address. */
export async function codeForNewPassword(place: Place, email: string): Promise<string | null> {
  const { code, said, problem } = await ask(place, 'reset-password', email);
  if (code !== 0) { if (problem.startsWith('No account')) return null; throw new Error(problem === '' ? `The command ended with ${code}` : problem); } // no text
  const secret = /^[\w-]{16,}$/.exec(said.split('\n').at(-1)?.trim() ?? '')?.[0];
  if (secret === undefined) throw new Error('The command didn’t say a code');
  return secret;
}
