import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { stop } from '../install.ts';
import type { Place } from '../place.ts';

/** Set for a keeper that runs below another one. */
export const IS_BELOW = 'TOASTABLE_KEPT';
/** With this it ends when another version has to go on. */
export const NEXT = 86;
const LOOK_MS = 500;
const SIGN_OF_LIFE_MS = 45_000;
/** How often it is started again if it can't put the data back at once, or can't write down that it has passed. */
const BACK_TRIES = 3;
/** A big database can take minutes to change. */
const LONGEST_TRIAL_MS = 15 * 60_000;

interface Options { signal?: AbortSignal; signOfLifeMs?: number; longestTrialMs?: number; /** For tests. */ start?: (place: Place) => Keeper }
interface Keeper { /** Resolves with its code. */ ended: Promise<number>; askToStop(): void; kill(): void }

/** The keeper of the version that goes on now. It ends when this one does, because then its channel closes. */
export function startKeeper(place: Place, entry = place.directOf(place.now ?? '')): Keeper {
  const [program, ...args] = entry;
  const child = spawn(program, args, { cwd: place.folder, env: { ...process.env, [IS_BELOW]: '1' }, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });
  const failed = new Promise<number>((resolve) => { child.on('error', () => { resolve(1); }); });
  return {
    // Not "close": that may never come once the channel was closed from here.
    ended: Promise.race([once(child, 'exit').then(([code]) => (typeof code === 'number' ? code : 1)), failed]),
    askToStop: () => { if (child.connected) child.disconnect(); }, kill: () => { child.kill('SIGKILL'); },
  };
}

/** Only that wasn't written down to the end. From then on people work with the new version, so it never goes back. */
const hasPassed = (place: Place): boolean => place.trial?.isWatched === true && place.current === place.trial.to;

/** Starts the chosen version and stays above it, so that whatever started this one still has something to hold on to. Resolves with the code to end with. */
export async function keepNext(place: Place, { signal, signOfLifeMs = SIGN_OF_LIFE_MS, longestTrialMs = LONGEST_TRIAL_MS, start = startKeeper }: Options = {}): Promise<number> {
  for (let backs = 0; ;) {
    if (signal?.aborted) return 0;
    const asked = Date.now();
    const keeper = start(place);
    const code = { now: null as number | null };
    void keeper.ended.then((ended) => { code.now = ended; });
    let [hasLived, isOverdue, isAsked] = [false, false, false];
    while (code.now === null) {
      await Promise.race([pause(LOOK_MS), keeper.ended]);
      if (signal?.aborted && !isAsked) { isAsked = true; keeper.askToStop(); }
      // Putting back a big database takes its time and says nothing meanwhile. To end that would leave nothing that runs.
      if (isAsked || isOverdue || place.trial?.step !== 'trying' || hasPassed(place)) continue;
      hasLived ||= Date.parse(place.state?.at ?? '') >= asked - 1;
      const waited = Date.now() - asked;
      if (waited <= (hasLived ? longestTrialMs : signOfLifeMs)) continue;
      isOverdue = true;
      // With its server, if it still listens.
      await stop(place).catch(() => {});
      keeper.kill();
    }
    if (isAsked) return 0;
    const { trial } = place;
    if (code.now === NEXT) continue;
    // It ended because somebody stopped Toastable. An open trial goes on with the next start.
    if (!isOverdue && code.now === 0) return 0;
    if (trial && (trial.step === 'back' || hasPassed(place)) && ++backs <= BACK_TRIES) { await pause(LOOK_MS); continue; }
    if (!trial || trial.step === 'back' || hasPassed(place)) return code.now === 0 ? 1 : code.now;
    // The version before puts its own data back: it knows best what belongs to it.
    // no text
    place.trial = { ...trial, step: 'back', reason: isOverdue && !hasLived ? 'The new version gave no sign of life' : `The new version ended with the code ${code.now}` };
    place.current = trial.from;
  }
}
