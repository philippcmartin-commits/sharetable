import { existsSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { makeOwn } from './folders.ts';
import { alone, startAndWait, stop } from './install.ts';
import type { Job } from './install.ts';
import { flushFolder } from './place.ts';
import type { Place, State } from './place.ts';

/** Programs that look for viruses hold what is new for a moment. */
const TRIES = 20;
const BETWEEN_MS = 250;

/**
 * Puts a backup in place of the data. It is restored beside it first, while everybody goes on working, and the folders change places only when it is whole.
 * The data from before is never deleted here. `bring` restores into the folder it gets and says whether that worked.
 */
export const restoreBackup = ({ place, system, say, warn, signOfLifeMs }: Omit<Job, 'release'>, bring: (folder: string) => boolean, now = new Date()): Promise<{ before: string; state: State } | null> => alone(place, async () => {
  if (place.trial) throw new Error('The last update isn\'t decided yet. Start ShareTable, wait until it runs, and try again.');
  finishSwap(place);
  const { data, name } = place.settings;
  const moment = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const [restored, before] = [`${data}-restored-${moment}`, `${data}-before-${moment}`];
  if (existsSync(restored) || existsSync(before)) throw new Error(`${restored} is there already. Try again in a moment.`);
  makeOwn(restored, { system, warn });
  let isWhole = false;
  try { isWhole = bring(restored); } finally { if (!isWhole) rmSync(restored, { recursive: true, force: true, maxRetries: 5 }); }
  if (!isWhole) return null;
  const wasRunning = place.isRunning;
  if (wasRunning) { say('Stopping ShareTable'); await stop(place); }
  // So that nothing starts in between.
  const lock = place.lock();
  if (!lock) throw new Error(`ShareTable was started again meanwhile. Nothing was changed. The restored data is in ${restored}`);
  try {
    place.swap = { restored, before };
    for (let left = TRIES; ; left -= 1) {
      try { finishSwap(place); break; } catch (error) {
        if (left > 1) { await pause(BETWEEN_MS); continue; }
        // The first of the two didn't work, so everything is where it was.
        if (existsSync(data)) place.swap = null;
        throw new Error(`The folder ${data} can't be moved. Close programs that use it. The restored data is in ${restored}. ${error instanceof Error ? error.message : ''}`, { cause: error });
      }
    }
  } catch (error) {
    lock.release();
    if (wasRunning && place.swap === null) system.start(name, place.command, place.direct);
    throw error;
  }
  lock.release();
  return { before, state: await startAndWait({ place, system, ...(signOfLifeMs ? { signOfLifeMs } : {}) }) };
});

/** Also before each start: after a power cut between the two moves there would be no data at all. */
export function finishSwap(place: Place): void {
  const { swap } = place;
  if (!swap) return;
  const { data } = place.settings;
  if (existsSync(swap.restored)) {
    if (existsSync(data)) renameSync(data, swap.before);
    renameSync(swap.restored, data);
  } else if (!existsSync(data) && existsSync(swap.before)) {
    // Somebody took the restored folder away. Without this the next start would begin with an empty one.
    renameSync(swap.before, data);
  }
  flushFolder(dirname(data));
  place.swap = null;
}
