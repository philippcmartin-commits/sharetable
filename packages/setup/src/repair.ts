import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { copyBeforeRepair } from './dataCopy.ts';
import { makeOwn } from './folders.ts';
import { keepRecords, lookAt, settingsFor } from './found.ts';
import type { Answer, Found } from './found.ts';
import { alone, closeWindow, installedElsewhere, needSpace, startAndWait, stop, versionOf, writeCommand } from './install.ts';
import type { Job } from './install.ts';
import type { State } from './place.ts';
import { bringBeside, changeBack, changePlaces, forgetBefore, isSameProgram } from './programFiles.ts';
import { Refusal, messageOf } from './refusal.ts';
import { finishSwap } from './restore.ts';
import { hasTables } from './tables.ts';

/** A server that says it runs answers at once. */
const ANSWER_MS = 10_000;
const LOOK_MS = 250;

interface Wish extends Answer {
  /** Only counts if it is switched off or nothing is there (`systems/autostart.ts`). */ autostart: boolean;
  /** Before the start: whoever has to look why it fails needs a way in. */ addToMenu: () => Promise<void>;
  answerMs?: number;
}
/** What was done. `files`, `command`, `current`, `settings`: this was missing or not as it should be. */
export interface Repaired {
  state: State; /** The folder of the tables. */ data: string; /** Of the tables, as they were. null: there were none. */ copy: string | null;
  files: boolean; command: boolean; current: boolean; settings: boolean;
  /** `kept`: it did before. `back`: that was damaged. `on`: the person wants it. `off`: it didn't, and still doesn't. */ autostart: 'kept' | 'back' | 'on' | 'off' | 'refused';
}

/** The version of the setup file can repair the same version only: an older program could damage newer tables, and a newer one is an update. */
function needSameVersion(found: Found | null, version: string, folder: string): asserts found is Found {
  if (!found) throw new Error(`There is no ShareTable in ${folder} that could be repaired. Say its folder with --to`);
  if (found.version !== null && found.version !== version) throw new Error(`Version ${found.version} is installed, and this is ${version}. Only the same version can repair it`);
}

/**
 * Puts back everything that an installation makes, then starts it. Whatever was already right stays untouched. The tables are only ever copied. It may be cut off
 * anywhere and done again: each step leaves something that the next attempt recognises.
 */
export async function repair(job: Job, wish: Wish): Promise<Repaired> {
  const { place, release } = job;
  const version = versionOf(release);
  if (resolve(release) === resolve(place.version(version))) throw new Error('An installed ShareTable can\'t put back its own files. Open the setup file and choose "Repair", or use this command out of the folder you downloaded');
  // Before a lock leaves our mark in a folder of somebody else.
  needSameVersion(lookAt(job, wish.name), version, place.folder);
  if (!existsSync(place.folder)) makeOwn(place.folder, job);
  return alone(place, () => putBack(job, wish, version));
}

async function putBack(job: Job, wish: Wish, version: string): Promise<Repaired> {
  const { place, system, release, say, warn } = job;
  const found = lookAt(job, wish.name);
  needSameVersion(found, version, place.folder);
  // Everything that can be refused is refused while it still runs.
  const settings = settingsFor(place, found, wish);
  needSpace(place);
  const isWhole = isSameProgram(release, place.version(version));
  if (!isWhole) { say('Copying the program'); bringBeside(place, release, version); }
  await closeWindow(place);
  const [wasRunning, didAnswer] = [place.isRunning, place.isRunning && place.state?.phase === 'running'];
  if (wasRunning) { say('Stopping ShareTable'); await stop(place); }
  // So that nothing starts in between.
  const lock = place.lock();
  if (!lock) throw new Error('ShareTable was started again meanwhile. Nothing was changed.');
  const done = { data: settings.data, files: !isWhole, command: false, current: place.current === null, settings: found.asksForTables };
  let [hasBefore, copy]: [boolean, string | null] = [false, null];
  try {
    keepRecords(job, settings, version);
    finishSwap(place);
    if (hasTables(settings.data)) { say('Copying the tables'); copy = copyBeforeRepair(settings.data); }
    if (!isWhole) hasBefore = await changePlaces(place, version);
    done.command = writeCommand(place, system, version);
  } catch (error) {
    lock.release();
    if (wasRunning) system.start(settings.name, place.command, place.direct);
    throw error;
  }
  lock.release();
  const autostart = startByItself(job, settings.name, wish.autostart);
  try { await wish.addToMenu(); } catch (error) { warn('menu', `There is no entry in the menu. ${messageOf(error)}`); }
  say(`Starting version ${version}`);
  try {
    const state = await startAndWait(job);
    // An update from before wasn't decided yet, and now it is.
    if (state.version !== version) throw new Refusal('wentBack', `Version ${version} did not start, so ${state.version} runs again and the data is as before that update. The reason was: ${place.outcome?.reason ?? 'unknown'}`);
    await needAnswer(state, wish.answerMs);
    forgetBefore(place, version);
    return { ...done, state, copy, autostart };
  } catch (error) {
    if (error instanceof Refusal && error.why === 'wentBack') { forgetBefore(place, version); throw error; }
    let end = '';
    // Those from before did run, so they are the better ones.
    if (hasBefore && didAnswer) try {
      await stop(place);
      await changeBack(place, version);
      system.start(settings.name, place.command, place.direct);
      end = '\nThe files from before are back, because it ran with them.';
    } catch (second) { end = `\n${messageOf(second)}`; }
    throw new Refusal('stillBroken', `${messageOf(error)}${end}\nThe tables are in ${settings.data}${copy === null ? '' : `, and a copy from before the repair in ${copy}`}`);
  }
}

function startByItself(job: Job, name: string, isWished: boolean): Repaired['autostart'] {
  const { place, system, warn } = job;
  const now = system.startsItself(name, place.command);
  if (now === 'on') return 'kept';
  if (now !== 'damaged' && !isWished) return 'off';
  try {
    const other = installedElsewhere(job, name);
    if (other !== null) throw new Error(`Under this name the ShareTable in ${other} is started`);
    system.register(name, place.command);
    return now === 'damaged' ? 'back' : 'on';
  } catch (error) { warn('autostart', `It doesn't start by itself. ${messageOf(error)}`); return 'refused'; }
}

/** Only says where the tables are, or that somebody wants new ones. The installed ShareTable can do that itself, because none of its files change. */
export const goOnWith = (job: Omit<Job, 'release'>, answer: Answer): Promise<State> => alone(job.place, async () => {
  const { place, say } = job;
  const found = lookAt(job, answer.name);
  if (!found) throw new Error(`There is no ShareTable in ${place.folder}`);
  const settings = settingsFor(place, found, answer);
  if (!found.asksForTables && place.isRunning && place.state) return place.state;
  await stop(place);
  const lock = place.lock();
  if (!lock) throw new Error('ShareTable was started again meanwhile. Nothing was changed.');
  try {
    keepRecords(job, settings, found.version);
    if (found.asksForTables && hasTables(settings.data)) { say('Copying the tables'); copyBeforeRepair(settings.data); }
  } finally { lock.release(); }
  return startAndWait(job);
});

/** A program can run and still answer nobody. */
async function needAnswer({ url = '' }: State, longestMs = ANSWER_MS): Promise<void> {
  for (const until = Date.now() + longestMs; ;) {
    try {
      const answer = await fetch(new URL('/api/v1/setup', url), { signal: AbortSignal.timeout(longestMs), redirect: 'error' });
      // Always to its end: behind an answer that nobody reads, the next question can wait for many seconds, and so can the server when it stops.
      await answer.text();
      if (answer.ok) return;
    } catch { /* Not yet, or never. */ }
    if (Date.now() > until) throw new Error(`ShareTable runs, but it doesn't answer at ${url}`);
    await pause(LOOK_MS);
  }
}
