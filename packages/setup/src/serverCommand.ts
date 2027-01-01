import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { alone, startAndWait, stop } from './install.ts';
import type { Job } from './install.ts';
import type { Place } from './place.ts';
import { Refusal } from './refusal.ts';
import { lackOf, lostTables } from './tables.ts';

/** If the version that is being tried goes back, so do its tables, and with them whatever was changed meanwhile. Nobody would hear of it. */
function needDecided(place: Place): void {
  if (place.trial) throw new Refusal('notDecided', 'The last update isn\'t decided yet. Start Toastable if it doesn\'t run, wait a moment, and try again.'); // no text
}
/** Some commands of the server need the data folder for themselves. Whoever works with Toastable is disconnected meanwhile. */
export const whileStopped = <T>({ place, system }: Pick<Job, 'place' | 'system'>, work: () => T | Promise<T>): Promise<T> => alone(place, async () => {
  needDecided(place);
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
      cwd: place.folder, env: { ...process.env, ...(keyFile ? { TOASTABLE_KEY_FILE: keyFile } : {}) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let [said, problem] = ['', ''];
    child.stdout.on('data', (part: Buffer) => { said += String(part); });
    child.stderr.on('data', (part: Buffer) => { problem += String(part); });
    child.on('error', failed);
    child.on('close', (code) => { done({ code, said: said.trim(), problem: problem.trim() }); });
  });
}
/** What the server says if somebody who manages it signs in with a password alone. */
const NO_SECOND_FACTOR = 'No second factor'; // no text
/** Only while the server is stopped. null: first everybody who manages this Toastable needs a second factor. */
async function asked(place: Place, ...words: string[]): Promise<string | null> {
  const { code, said, problem } = await ask(place, ...words);
  if (code !== 0 && !problem.includes(NO_SECOND_FACTOR)) throw new Error(problem === '' ? `The command ended with ${code}` : problem); // no text
  return code === 0 ? said : null;
}
export const isReadyForInternet = async (place: Place): Promise<boolean> => await asked(place, 'ready-for-internet') !== null;
export const openToInternet = async (place: Place, host: string, port: number): Promise<boolean> => await asked(place, 'open-to-internet', `https://${host}`, '--door-port', String(port)) !== null;
/** As it was before. true: devices in the own network get in again. */
export const closeToInternet = async (place: Place): Promise<boolean> => (await asked(place, 'leave-internet'))?.includes('own network is back') ?? false; // no text
/** Takes Toastable off the internet. What is left at Cloudflare is for the person to delete. null: it wasn't there. */
export async function leaveInternet(job: Pick<Job, 'place' | 'system'>): Promise<{ name: string; host: string; isNetworkBack: boolean } | null> {
  const { way } = job.place;
  if (way === null) return null;
  needDecided(job.place);
  // The tunnel first: whatever fails after that, nobody comes in any more.
  await alone(job.place, () => { job.place.closeWay(); return Promise.resolve(); });
  return { name: way.name, host: way.host, isNetworkBack: await whileStopped(job, () => closeToInternet(job.place)) };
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
