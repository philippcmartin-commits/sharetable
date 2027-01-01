import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { compareVersions } from '../../shared/src/model/versions.ts';
import { copyBeforeInstall, copyBeforeUpdate } from './dataCopy.ts';
import { makeDataFolder, makeOwn, needGoodFolders, notEmpty } from './folders.ts';
import { keepRecords, lookAt, settingsFor } from './found.ts';
import type { Answer } from './found.ts';
import { Place, flushFolder, isVersion } from './place.ts';
import type { Settings, State } from './place.ts';
import { doesNotRun, flushAll, whyNotRunning } from './programFiles.ts';
import { Refusal, messageOf } from './refusal.ts';
import type { Trouble } from './refusal.ts';
import { isSameCommand, isStillThere } from './systems/system.ts';
import type { System } from './systems/system.ts';
import { canGoBack, hasTables, lackOf, lookAtTables, lostTables, troubleWith } from './tables.ts';
import { Trials } from './trial.ts';

/** Changing a big database can take minutes, but the program itself has to be there soon. */
const SIGN_OF_LIFE_MS = 45_000;
const LONGEST_START_MS = 15 * 60_000;
const LONGEST_STOP_MS = 45_000;
const LONGEST_CLOSE_MS = 5000;
const LOOK_MS = 250;
/** The program with its own Node, and some room for data. */
const LEAST_FREE = 1_000_000_000;
export const USUAL_PORT = 4300;
export const USUAL_NAME = 'Toastable';

export interface Job {
  place: Place; system: System; /** The folder `program` of what was downloaded or built. */ release: string; /** What is being done. */ say: (line: string) => void;
  /** What went wrong on the way without stopping it. */ warn: (trouble: Trouble, line: string) => void; signOfLifeMs?: number;
}

export const versionOf = (program: string): string => {
  const { version } = JSON.parse(readFileSync(join(program, 'package.json'), 'utf8')) as { version: string };
  if (!isVersion(version)) throw new Error(`"${version}" is not a version`);
  return version;
};

/** One command at a time may change something here. */
export async function alone<T>(place: Place, work: () => Promise<T>): Promise<T> {
  const lock = place.lockWork();
  if (!lock) throw new Refusal('busy', 'Another command for Toastable is still working. Try again when it is done.');
  try { return await work(); } finally { lock.release(); }
}

/** The Toastable that the system starts under this name, if it lies in another folder. One whose program is gone counts for nothing. */
export function installedElsewhere({ place, system }: Pick<Job, 'place' | 'system'>, name: string): string | null {
  const command = system.registeredAt(name);
  return command === null || isSameCommand(command, place.command) || !isStillThere(command) ? null : dirname(command);
}

/** Where the setup goes on: at the Toastable that is here already, wherever its folder is, or else at the usual place. */
export function placeToUse(system: System, name: string): Place {
  const usual = new Place(system.usual.program);
  const elsewhere = usual.isThere ? null : installedElsewhere({ place: usual, system }, name);
  const other = new Place(elsewhere ?? usual.folder);
  return other.isThere ? other : usual;
}

interface InstallOptions { autostart: boolean; /** Before the first start: whoever has to look why it fails needs a way in. */ addToMenu?: () => Promise<void> }
/** The first time on this computer, or once more if it has never run: then the folder may be another one. */
export async function install(job: Job, settings: Settings, options: InstallOptions): Promise<State> {
  versionOf(job.release);
  if (job.place.hasLostRecords) throw new Refusal('tablesUnknown', `A Toastable in ${job.place.folder} is damaged. Repair it, so that nothing is made anew beside its tables`);
  needGoodFolders(job.place, settings);
  needNoDamage(job.place, settings.data);
  const elsewhere = installedElsewhere(job, settings.name);
  if (elsewhere !== null) throw new Refusal('elsewhere', `A Toastable is installed in ${elsewhere} already. To update it, use --to with this folder. For a second one, give it a name of its own with --name`);
  if (!(await isFree(settings.port))) throw new Refusal('portUsed', `Port ${settings.port} is used by another program. Choose another one with --port ${settings.port + 1}`);
  const { place } = job;
  makeOwn(place.folder, job, place.isLeftOver);
  makeDataFolder(settings.data, job);
  return alone(place, async () => {
    if (place.isUntried) await takeBack(job);
    if (place.isInstalled) throw new Error('It was installed by another command meanwhile');
    // The app that is already here may be what is running this.
    if (resolve(job.release) !== resolve(place.version(place.current ?? 'none'))) await closeWindow(place);
    if (!place.hasAppOnly) { place.dropFiles(); place.dropRest(); }
    return bringIn(job, settings, options);
  });
}
/** The file is there, but no tables in it: new ones in its place would look as if everything was gone. Only a first start that was cut off leaves such a file. */
export function needNoDamage(place: Place, data: string): void {
  const now = lookAtTables(data);
  if (now === 'damaged' || (now === 'empty' && place.beginsIn !== data)) throw new Refusal('tablesDamaged', `There are tables of a Toastable in ${data}, but they are damaged. Choose another folder with --data. Nothing was changed.`);
}
/** What never ran is no installation yet. The app stays, because it may be what is running this. */
async function takeBack({ place, system }: Job): Promise<void> {
  await stop(place);
  if (place.isInstalled) system.unregister(place.settings.name, place.command);
  place.forgetSettings();
}
async function bringIn({ place, system, release, say, warn, signOfLifeMs }: Job, settings: Settings, { autostart, addToMenu }: InstallOptions): Promise<State> {
  const version = versionOf(release);
  needSpace(place);
  bring(place, release, version);
  if (hasTables(settings.data)) { say('Copying the tables that are there'); copyBeforeInstall(settings.data); } else place.beginsIn = settings.data;
  place.isUntried = true;
  place.settings = settings;
  writeCommand(place, system, version);
  place.current = version;
  if (autostart) {
    try { system.register(settings.name, place.command); } catch (error) { warn('autostart', `It was installed, but doesn't start by itself yet. ${messageOf(error)}`); }
  }
  if (addToMenu) try { await addToMenu(); } catch (error) { warn('menu', `There is no entry in the menu. ${messageOf(error)}`); }
  return startAndWait({ place, system, ...(signOfLifeMs ? { signOfLifeMs } : {}) });
}

/** Another version over an installed one: the data is copied first, and if the new one doesn't run, everything is as before. The one that is there may be damaged. `answer`: for one that has lost its tables. */
export const update = (job: Job, answer?: Answer): Promise<State> => alone(job.place, () => {
  const { place } = job;
  const asked = answer ?? place.settingsFound ?? { port: USUAL_PORT, name: USUAL_NAME };
  const found = lookAt(job, asked.name);
  if (!found?.version) throw new Error('There is nothing to update');
  // As long as it runs, it decides that itself in a moment. If it can't run, this one takes its place.
  if (place.trial && place.isRunning) throw new Refusal('notDecided', 'The last update isn\'t decided yet. Wait a moment until Toastable runs, and try again.');
  keepRecords(job, settingsFor(place, found, asked), found.version);
  const trials = new Trials(place);
  trials.resume();
  if (troubleWith(place) !== null) trials.back('The tables were damaged');
  return exchange(job);
});
async function exchange({ place, system, release, say, signOfLifeMs }: Job): Promise<State> {
  const { trial, current } = place;
  const { data, name } = place.settings;
  // An update that isn't decided: its copy of the tables is the only one that surely was good, and the version of then the only one that surely ran.
  const undecided = trial && canGoBack(place, data) ? trial : null;
  const from = undecided?.from ?? current;
  const to = versionOf(release);
  if (!from) throw new Error('There is nothing to update');
  if (to === from || to === current) throw new Refusal('sameVersion', `Version ${to} is installed already. If something of it is damaged, use repair`);
  await closeWindow(place);
  bring(place, release, to);
  const wasRunning = place.isRunning;
  if (wasRunning) { say('Stopping Toastable'); await stop(place); }
  // Held until the new one is chosen, so that nothing starts in between.
  const lock = place.lock();
  if (!lock) throw new Error('Toastable was started again meanwhile. Nothing was changed.');
  try {
    say('Copying the database');
    choose({ place, system }, from, to, undecided?.copy);
  } catch (error) {
    lock.release();
    if (wasRunning) system.start(name, place.command, place.direct);
    throw error;
  }
  lock.release();
  say(`Starting version ${to}`);
  const state = await startAndWait({ place, system, ...(signOfLifeMs ? { signOfLifeMs } : {}) }).catch((error: unknown) => {
    const { outcome } = place;
    // The one from before was damaged. What people need to know is why the new one didn't run.
    if (outcome?.ok !== false) throw error;
    throw new Refusal('doesNotStart', `Version ${to} did not start, and ${from}, which was here before, doesn't either. The data is as before. The reason was: ${outcome.reason ?? 'unknown'}\n${messageOf(error)}`);
  });
  const outcome = place.outcome as Place['outcome'];
  if (!outcome?.ok) {
    // It may still be what keeps the old one running.
    dropOlder(place, [from]);
    throw new Refusal('wentBack', `Version ${to} did not start, so ${from} runs again and the data is as before. The reason was: ${outcome?.reason ?? 'unknown'}`);
  }
  // The one from before stays, everything older goes.
  dropOlder(place, [to, from]);
  return state;
}

/** From here on it is a trial, and the next start is that of the new version. Nothing may run. */
export function choose({ place, system }: Pick<Job, 'place' | 'system'>, from: string, to: string, copy = copyBeforeUpdate(place.settings.data, from)): void {
  place.outcome = null;
  place.trial = { from, to, copy, step: 'trying' };
  writeCommand(place, system, to);
  place.current = to;
}

/** The same for an update by a click: the version that runs now will watch the new one, and stays the one that is started until that has passed. */
export function tryOut(place: Place, from: string, to: string): void {
  const copy = copyBeforeUpdate(place.settings.data, from);
  place.outcome = null;
  place.trial = { from, to, copy, step: 'trying', isWatched: true };
}

/** Starts it and waits until it runs and no update is open any more. */
export async function startAndWait({ place, system, signOfLifeMs = SIGN_OF_LIFE_MS }: Pick<Job, 'place' | 'system' | 'signOfLifeMs'>): Promise<State> {
  const { name, data } = place.settings;
  const lack = lackOf(place);
  if (lack !== null) throw lostTables(data, lack);
  const asked = Date.now();
  system.start(name, place.command, place.direct);
  let hasLived = false;
  for (;;) {
    await pause(LOOK_MS);
    const state = place.state;
    const isNew = state !== null && Date.parse(state.at) >= asked - 1;
    hasLived ||= isNew;
    if (isNew && state.lack !== undefined) throw lostTables(data, state.lack);
    if (!place.trial && isNew && state.phase === 'running') return state;
    if (!place.trial && isNew && state.phase === 'waiting') throw new Refusal('doesNotStart', `Toastable doesn't start: ${state.problem ?? ''}\nMore stands in ${place.log}`);
    const waited = Date.now() - asked;
    if ((hasLived || waited <= signOfLifeMs) && waited <= LONGEST_START_MS) continue;
    if (!place.trial) throw new Refusal('doesNotStart', `Toastable did not start. More stands in ${place.log}`);
    // The new version doesn't even come as far as to judge itself.
    await stop(place);
    new Trials(place).back('The new version gave no sign of life');
    return startAndWait({ place, system, signOfLifeMs });
  }
}

export async function stop(place: Place): Promise<void> {
  if (!place.isRunning) return;
  place.askToStop();
  for (const until = Date.now() + LONGEST_STOP_MS; place.isRunning;) {
    if (Date.now() > until) throw new Error('Toastable did not stop. Try again, or restart the computer.');
    await pause(LOOK_MS);
  }
}

/** Only the app, on a computer that uses the Toastable of another one. A newer one takes the place of an older one. */
export async function installApp(job: Job): Promise<void> {
  const { place, system, release } = job;
  if (place.isThere) return;
  if (existsSync(place.folder) && readdirSync(place.folder).length > 0 && !place.isLeftOver) throw notEmpty(place);
  const version = versionOf(release);
  if (place.hasAppOnly && compareVersions(place.current ?? '', version) >= 0) return;
  makeOwn(place.folder, job, place.isLeftOver);
  await alone(place, async () => {
    needSpace(place);
    await closeWindow(place);
    bring(place, release, version);
    writeCommand(place, system, version);
    place.current = version;
    dropOlder(place, [version]);
  });
}

/** The app runs out of the folder of a version, so that one can't be changed while it is open. */
export async function closeWindow(place: Place): Promise<void> {
  if (!place.isWindowOpen) return;
  place.askWindow('close');
  for (const until = Date.now() + LONGEST_CLOSE_MS; place.isWindowOpen && Date.now() < until;) await pause(LOOK_MS);
  place.windowAsked('close');
}

/** Takes the program away, apart from the versions, because this one is still running. The data stays, whatever happens. Can be done again if it was cut off. */
export const remove = (place: Place, system: System): Promise<void> => alone(place, async () => {
  await closeWindow(place);
  await stop(place);
  if (place.settingsFound) system.unregister(place.settingsFound.name, place.command);
  place.dropFiles();
});

/** What can't be deleted because it is open goes with the next update. */
export function dropOlder(place: Place, keep: readonly string[]): void {
  for (const old of readdirSync(place.versions)) if (!keep.includes(old)) try { rmSync(join(place.versions, old), { recursive: true, force: true, maxRetries: 5 }); } catch { /* The app of that version is still open. */ }
}
export function needSpace(place: Place): void {
  const { bavail, bsize } = statfsSync(place.folder);
  if (bavail * bsize < LEAST_FREE) throw new Refusal('full', 'Less than 1 GB is free on this disk');
}
/** Windows has no such right. */
const mayRun = (file: string): boolean => process.platform === 'win32' || (statSync(file).mode & 0o100) !== 0;
/** true: something of it was missing or different. */
export function writeCommand(place: Place, system: System, version: string): boolean {
  const text = system.command(place.folder);
  // Windows reads such a file while it runs, so it is only touched if it has to be.
  const isCommandRight = existsSync(place.command) && readFileSync(place.command, 'utf8') === text && mayRun(place.command);
  if (!isCommandRight) { writeFileSync(place.command, text, { mode: 0o755 }); if (process.platform !== 'win32') chmodSync(place.command, 0o755); }
  const launcher = join(place.version(version), 'Toastable.exe');
  if (!existsSync(launcher) || (existsSync(place.launcher) && readFileSync(launcher).equals(readFileSync(place.launcher)))) return !isCommandRight;
  // It only runs for a moment. If this is the moment, the one from before does the same.
  try { copyFileSync(launcher, place.launcher); } catch (error) { if (!existsSync(place.launcher)) throw error; }
  return true;
}
/** Copies the new version beside the others, and tries whether its Node runs here at all. */
function bring(place: Place, release: string, version: string): void {
  const arriving = join(place.versions, `${version}.arriving`);
  const folder = place.version(version);
  // The app that is here already makes a server of itself.
  if (resolve(release) === resolve(folder)) return;
  rmSync(arriving, { recursive: true, force: true });
  mkdirSync(place.versions, { recursive: true });
  cpSync(release, arriving, { recursive: true });
  flushAll(arriving);
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  renameSync(arriving, folder);
  flushFolder(place.versions);
  const reason = whyNotRunning(place.node(version), folder, version);
  if (reason === null) return;
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  throw doesNotRun(reason);
}

export const isFree = (port: number): Promise<boolean> => new Promise((done) => {
  const server = createServer().once('error', () => { done(false); }).listen(port, '127.0.0.1', () => { server.close(() => { done(true); }); });
});
