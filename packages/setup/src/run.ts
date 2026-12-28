import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { PARENT_LISTENS } from '../../server/src/app/parent.ts';
import type { ArrivedMessage, CopiesMessage, DoorMessage, RunningMessage } from '../../server/src/app/parent.ts';
import type { Place, State } from './place.ts';
import { finishSwap } from './restore.ts';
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

interface RunOptions { /** How long a new version has to run before it stays. */ wellMs?: number; patienceMs?: number; signal?: AbortSignal }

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

/** Keeps the server running until somebody asks for the end, or the tables are gone or damaged. Returns false if that is already being done. */
export async function run(place: Place, { wellMs = 10_000, patienceMs = PATIENCE_MS, signal }: RunOptions = {}): Promise<boolean> {
  const lock = place.lock();
  if (!lock) return false;
  const tunnel = new TunnelKeeper(place, (text) => { note(place, text); });
  try {
    place.forgetStop();
    const told = new Told(place);
    const trials = new Trials(place);
    let problem = '';
    const isOver = (): boolean => place.isAskedToStop || signal?.aborted === true;
    for (let rest = FIRST_PAUSE_MS; !isOver();) {
      const lack = await waitForTables(place, told, isOver, patienceMs);
      if (isOver()) break;
      if (lack !== null) {
        note(place, `The tables are ${lack}, so nothing was started`);
        await told.end({ ...stateNow(place, 'stopped'), lack });
        return true;
      }
      finishSwap(place);
      trials.resume();
      // The new version did that, and there is a copy. Without one the next look says so.
      if (troubleWith(place) !== null) { trials.back(problem || 'The tables were damaged'); continue; }
      const began = Date.now();
      problem = await serveOnce(place, told, isOver, wellMs, trials, tunnel);
      if (isOver()) break;
      note(place, `The server ended. ${problem}`);
      if (trials.failed(problem)) { rest = FIRST_PAUSE_MS; continue; }
      if (Date.now() - began > STABLE_MS) rest = FIRST_PAUSE_MS;
      told.say({ ...stateNow(place, 'waiting'), problem });
      for (const until = Date.now() + rest; Date.now() < until && !isOver();) { await pause(Math.min(LOOK_MS, rest)); told.again(); }
      rest = Math.min(rest * 2, LONGEST_PAUSE_MS);
    }
    await told.end(stateNow(place, 'stopped'));
    place.forgetStop();
    return true;
  } finally { await tunnel.end(); lock.release(); }
}
const stateNow = (place: Place, phase: State['phase']): State => ({ phase, version: place.current ?? '', at: new Date().toISOString() });

/** A disk may come a little later than the person. Its folder is never made in its place. */
async function waitForTables(place: Place, told: Told, isOver: () => boolean, patienceMs: number): Promise<Lack | null> {
  for (const until = Date.now() + patienceMs, since = stateNow(place, 'waiting'); ;) {
    const lack = lackOf(place);
    if (lack !== 'missing' || isOver() || Date.now() > until) return lack;
    if (place.state?.at !== since.at) told.say({ ...since, lack });
    await pause(LOOK_MS);
  }
}

/** One life of the server. Resolves with the last it said. */
async function serveOnce(place: Place, told: Told, isOver: () => boolean, wellMs: number, trials: Trials, tunnel: TunnelKeeper): Promise<string> {
  const version = place.current;
  if (!version) throw new Error(`${place.folder} doesn't say which version runs`);
  const { data, port, keyFile } = place.settings;
  told.say(stateNow(place, 'starting'));
  const child = spawn(place.node(version), ['--disable-warning=ExperimentalWarning', join(place.version(version), 'server.js'), 'start', '--data', data, '--port', String(port)], {
    // A folder that stays, so that no version is held by it.
    cwd: place.folder, env: { ...process.env, [PARENT_LISTENS]: '1', ...(keyFile ? { SHARETABLE_KEY_FILE: keyFile } : {}) }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true,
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
  const writeDown = (): void => { if (runs && ended === null) told.say({ ...runs, door, ...arrived, ...(tunnelSaid === null ? {} : { tunnel: tunnelSaid }) }); };
  // From here on there are tables, and never again are new ones made in their place.
  const endBeginning = (): void => { isBeginning = !attempt(() => { place.isUntried = false; place.beginsIn = null; }); };
  const hear = (text: Buffer): void => { said = (said + String(text)).slice(-SAID_LENGTH); note(place, String(text)); };
  child.stdout?.on('data', hear);
  child.stderr?.on('data', hear);
  child.on('message', (message) => {
    const news = message as RunningMessage | DoorMessage | ArrivedMessage | CopiesMessage;
    if (news.type === 'copies') { copies = news.copies; return; }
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

  let askedAt = 0;
  while (ended === null) {
    if (askedAt === 0 && isOver()) {
      askedAt = Date.now();
      if (child.connected) child.send('stop', () => {}); else child.kill();
    }
    if (askedAt > 0 && Date.now() - askedAt > LONGEST_STOP_MS) child.kill('SIGKILL');
    told.again();
    // Only beside a server that answers: until then nobody has to come in.
    if (runningSince > 0 && askedAt === 0) tunnel.look(door?.internet);
    if (tunnel.state !== tunnelSaid) { tunnelSaid = tunnel.state; writeDown(); }
    if (isBeginning) endBeginning();
    if (hasNews && Date.now() - arrivedLast >= BETWEEN_ARRIVALS_MS) { [hasNews, arrivedLast] = [false, Date.now()]; writeDown(); }
    // Until it works: the app may be reading the old one just now, and nobody says it a second time.
    if (copies && hasKept(place, copies)) copies = null;
    if (runningSince > 0 && Date.now() - runningSince >= wellMs) attempt(() => { trials.passed(); });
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
