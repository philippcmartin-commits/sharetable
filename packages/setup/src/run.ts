import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { BRINGS_UPDATES, LAST_UPDATE, PARENT_LISTENS } from '../../server/src/app/parent.ts';
import type { ArrivedMessage, CopiesMessage, DoorMessage, NotUpdatedMessage, RunningMessage, UpdateMessage } from '../../server/src/app/parent.ts';
import { bringDownloaded, downloadsOf } from './arriving/arrive.ts';
import { closeWindow, dropOlder, tryOut } from './install.ts';
import type { Place, State } from './place.ts';
import { writeCommand } from './programFiles.ts';
import { messageOf } from './refusal.ts';
import { finishSwap } from './restore.ts';
import type { System } from './systems/system.ts';
import { lackOf, troubleWith } from './tables.ts';
import type { Lack } from './tables.ts';
import { TunnelKeeper } from './tunnel/keeper.ts';
import { Trials } from './trial.ts';

const LOOK_MS = 500;
const FIRST_PAUSE_MS = 1000;
const LONGEST_PAUSE_MS = 60_000;
/** After running this long, the next crash is a new story. */
const STABLE_MS = 10 * 60_000;
/** A server that doesn't end by then is ended. */
const LONGEST_STOP_MS = 30_000;
/** So long it is waited for a disk that isn't there yet when somebody signs in. */
const PATIENCE_MS = 5 * 60_000;
/** Somebody can load the page many times in a second. The first time is written down at once. */
const BETWEEN_ARRIVALS_MS = 3000;
const LOG_BYTES = 1_000_000;
/** The end of what the server said, for somebody who asks why it doesn't run. */
const SAID_LENGTH = 2000;
/** A big database can take minutes to change. Longer than others wait for it, so that only one of them decides. */
const LONGEST_TRIAL_MS = 20 * 60_000;

interface RunOptions { /** How long a new version has to run before it stays. */ wellMs?: number; longestTrialMs?: number; patienceMs?: number; signal?: AbortSignal;
  /** With it, this can put another version in place while it runs. */ system?: System; /** Below another keeper, which starts the next one. */ isBelow?: boolean }
/** `busy`: that is already being done. `next`: another version has to go on, and its own keeper starts it. */
export type Ending = 'busy' | 'ended' | 'next';
/** Goes on once nothing runs any more. */ interface Coming { version: string; release(): void }

/** Whether it worked. For what can be done again a little later, and is no reason to stop anything. */
const attempt = (work: () => void): boolean => { try { work(); return true; } catch { return false; } };
/** Writes down how it is, for whoever asks. If the file can't be written just now, the newest word waits for the next round. */
class Told {
  readonly #place: Place;
  #waits: State | null = null;
  constructor(place: Place) { this.#place = place; }
  say(state: State): void { this.#waits = state; this.again(); }
  again(): void { const state = this.#waits; if (state && attempt(() => { this.#place.state = state; })) this.#waits = null; }
  /** Nobody is there to do it later. */
  async end(state: State): Promise<void> { this.say(state); for (let tries = 5; this.#waits && tries > 0; tries -= 1) { await pause(LOOK_MS); this.again(); } }
}

/** Keeps the server running until somebody asks for the end, the tables are gone or damaged, or another version has to go on. */
export async function run(place: Place, { wellMs = 10_000, longestTrialMs = LONGEST_TRIAL_MS, patienceMs = PATIENCE_MS, signal, system, isBelow = false }: RunOptions = {}): Promise<Ending> {
  const lock = place.lock();
  if (!lock) return 'busy';
  const tunnel = new TunnelKeeper(place, (text) => { note(place, text); });
  try {
    place.forgetStop();
    const told = new Told(place);
    const trials = new Trials(place, isBelow);
    let problem = '';
    const isOver = (): boolean => place.isAskedToStop || signal?.aborted === true;
    for (let rest = FIRST_PAUSE_MS; !isOver();) {
      const lack = await waitForTables(place, told, isOver, patienceMs);
      if (isOver()) break;
      if (lack !== null) {
        note(place, `The tables are ${lack}, so nothing was started`);
        await told.end({ ...stateNow(place, 'stopped'), lack });
        return 'ended';
      }
      finishSwap(place);
      trials.resume();
      // The new version did that, and there is a copy. Without one the next look says so.
      if (troubleWith(place) !== null) { trials.back(problem || 'The tables were damaged'); if (isBelow) return 'next'; continue; }
      const began = Date.now();
      const life: Life = { place, told, isOver, wellMs, longestTrialMs, trials, tunnel, isBelow, system: system ?? null, coming: null, preparing: null, isOverdue: false };
      problem = await serveOnce(life);
      // It holds the lock for everybody else who wants to change something.
      await life.preparing;
      const { coming } = life;
      if (isOver()) { coming?.release(); break; }
      if (coming && system) {
        const from = place.current ?? '';
        try { tryOut(place, from, coming.version); return 'next'; } catch (error) {
          note(place, `The update was not begun. ${messageOf(error)}`);
          place.outcome = { from, to: coming.version, ok: false, at: new Date().toISOString(), reason: messageOf(error) };
        } finally { coming.release(); }
        continue;
      }
      note(place, `The server ended. ${problem}`);
      if (life.isOverdue) { trials.back('The new version never got ready'); continue; }
      if (trials.failed(problem)) { if (isBelow) return 'next'; rest = FIRST_PAUSE_MS; continue; }
      if (Date.now() - began > STABLE_MS) rest = FIRST_PAUSE_MS;
      told.say({ ...stateNow(place, 'waiting'), problem });
      for (const until = Date.now() + rest; Date.now() < until && !isOver();) { await pause(Math.min(LOOK_MS, rest)); told.again(); }
      rest = Math.min(rest * 2, LONGEST_PAUSE_MS);
    }
    await told.end(stateNow(place, 'stopped'));
    place.forgetStop();
    return 'ended';
  } finally { await tunnel.end(); lock.release(); }
}
const stateNow = (place: Place, phase: State['phase']): State => ({ phase, version: place.now ?? '', at: new Date().toISOString() });

/** A disk may come a little later than the person. Its folder is never made in its place. */
async function waitForTables(place: Place, told: Told, isOver: () => boolean, patienceMs: number): Promise<Lack | null> {
  for (const until = Date.now() + patienceMs, since = stateNow(place, 'waiting'); ;) {
    const lack = lackOf(place);
    if (lack !== 'missing' || isOver() || Date.now() > until) return lack;
    if (place.state?.at !== since.at) told.say({ ...since, lack });
    await pause(LOOK_MS);
  }
}

interface Life {
  place: Place; told: Told; isOver: () => boolean; wellMs: number; trials: Trials; tunnel: TunnelKeeper; isBelow: boolean; system: System | null; /** Another version is ready, so this life ends. */ coming: Coming | null;
  preparing: Promise<void> | null;
  longestTrialMs: number; /** A new version that never got ready. */ isOverdue: boolean;
}
/** Puts the version beside the others that an admin has asked for. Throws if that isn't possible, and then nothing has changed. */
async function prepare(place: Place, version: string): Promise<Coming> {
  if (place.trial) throw new Error('The last update isn\'t decided yet');
  const work = place.lockWork();
  if (!work) throw new Error('Another command for Toastable is still working');
  try { bringDownloaded(place, version); await closeWindow(place); } catch (error) { work.release(); throw error; }
  return { version, release: () => { work.release(); } };
}

/** One life of the server. Resolves with the last it said. */
async function serveOnce(life: Life): Promise<string> {
  const { place, told, wellMs, trials, tunnel, isBelow, system } = life;
  const isOver = (): boolean => life.isOver() || life.coming !== null;
  const version = place.now;
  if (!version) throw new Error(`${place.folder} doesn't say which version runs`);
  const { data, port, keyFile } = place.settings;
  told.say(stateNow(place, 'starting'));
  const brings = system ? { [BRINGS_UPDATES]: downloadsOf(place), [LAST_UPDATE]: JSON.stringify(place.outcome) } : {};
  const child = spawn(place.node(version), ['--disable-warning=ExperimentalWarning', join(place.version(version), 'server.js'), 'start', '--data', data, '--port', String(port)], {
    // A folder that stays, so that no version is held by it.
    cwd: place.folder, env: { ...process.env, [PARENT_LISTENS]: '1', ...brings, ...(keyFile ? { TOASTABLE_KEY_FILE: keyFile } : {}) }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true,
  });
  let said = '';
  let runningSince = 0;
  let ended: string | null = null;
  let runs: State | null = null;
  let door = null as DoorMessage['door'];
  let arrived: Pick<State, 'arrivedAt'> = {};
  let hasNews = false;
  let arrivedLast = 0;
  let isBeginning = false;
  let tunnelSaid = tunnel.state;
  let copies: CopiesMessage['copies'] | null = null;
  let isPreparing = false;
  const writeDown = (): void => { if (runs && ended === null) told.say({ ...runs, door, ...arrived, ...(tunnelSaid === null ? {} : { tunnel: tunnelSaid }) }); };
  // From here on there are tables, and never again are new ones made in their place.
  const endBeginning = (): void => { isBeginning = !attempt(() => { place.isUntried = false; place.beginsIn = null; }); };
  const hear = (text: Buffer): void => { said = (said + String(text)).slice(-SAID_LENGTH); note(place, String(text)); };
  child.stdout?.on('data', hear);
  child.stderr?.on('data', hear);
  child.on('message', (message) => {
    const news = message as RunningMessage | DoorMessage | ArrivedMessage | CopiesMessage | UpdateMessage;
    if (news.type === 'copies') { copies = news.copies; return; }
    if (news.type === 'update') {
      if (!system || isPreparing) return;
      isPreparing = true;
      const answer = (reason: string): void => { const no: NotUpdatedMessage = { type: 'notUpdated', version: news.version, reason }; if (child.connected) child.send(no, () => {}); };
      life.preparing = prepare(place, news.version).then((coming) => { life.coming = coming; }, (error: unknown) => { note(place, `No update. ${messageOf(error)}`); answer(messageOf(error)); }).finally(() => { isPreparing = false; });
      return;
    }
    // Written in the rounds below.
    if (news.type === 'arrived') { arrived = { arrivedAt: news.at }; hasNews = true; return; }
    if (news.type === 'running') {
      runningSince = Date.now();
      // First of the two: whoever waits for the state must find it done.
      endBeginning();
      runs = { ...stateNow(place, 'running'), url: news.url, ...(news.setupCode ? { setupCode: news.setupCode } : {}) };
    } else door = news.door;
    // The door may be open before the server says that it runs.
    writeDown();
  });
  child.on('error', (error) => { ended ??= error.message; });
  child.on('close', (code) => { ended ??= said.trim() || `It ended with the code ${code}`; });

  const began = Date.now();
  let askedAt = 0;
  while (ended === null) {
    if (askedAt === 0 && isOver()) {
      askedAt = Date.now();
      if (child.connected) child.send('stop', () => {}); else child.kill();
    }
    if (askedAt > 0 && Date.now() - askedAt > LONGEST_STOP_MS) child.kill('SIGKILL');
    // Whoever installs waits less long. This is for when nobody does any more, after a power cut.
    if (!isBelow && !life.isOverdue && runningSince === 0 && trials.isOn && Date.now() - began > life.longestTrialMs) { life.isOverdue = true; child.kill('SIGKILL'); }
    told.again();
    // Only beside a server that answers: until then nobody has to come in.
    if (runningSince > 0 && askedAt === 0) tunnel.look(door?.internet);
    if (tunnel.state !== tunnelSaid) { tunnelSaid = tunnel.state; writeDown(); }
    if (isBeginning) endBeginning();
    if (hasNews && Date.now() - arrivedLast >= BETWEEN_ARRIVALS_MS) { [hasNews, arrivedLast] = [false, Date.now()]; writeDown(); }
    // Until it works: the app may be reading the old one just now, and nobody says it a second time.
    if (copies && hasKept(place, copies)) copies = null;
    if (runningSince > 0 && Date.now() - runningSince >= wellMs) attempt(() => {
      if (isBelow && system && trials.isOn) attempt(() => { writeCommand(place, system, version); });
      const needed = trials.passed();
      if (needed && isBelow) dropOlder(place, needed);
    });
    await pause(Math.min(LOOK_MS, wellMs));
  }
  // Its port is free now, for anybody.
  tunnel.look(undefined);
  return ended;
}

/** At the start the server says it once more, though mostly nothing is new. A refused write is no reason to stop anything. */
function hasKept(place: Place, copies: CopiesMessage['copies']): boolean {
  try { if (JSON.stringify(place.copies) !== JSON.stringify(copies)) place.copies = copies; return true; } catch { return false; }
}
function note(place: Place, text: string): void {
  try {
    if (existsSync(place.log) && statSync(place.log).size > LOG_BYTES) renameSync(place.log, `${place.log}.old`);
    appendFileSync(place.log, `${new Date().toISOString()} ${text.trimEnd()}\n`, { mode: 0o600 });
  } catch { /* A full disk is no reason to stop the server. */ }
}
