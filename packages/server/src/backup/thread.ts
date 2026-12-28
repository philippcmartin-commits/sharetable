import { parentPort, workerData } from 'node:worker_threads';
import type { FolderOutcome, RoundJob } from './round.ts';
import { takeRound } from './round.ts';
import { BackupTrouble } from './trouble.ts';

/** `stop`: a number that both threads see. 1: come to an end. */
export interface ThreadInput { job: RoundJob; stop: Int32Array }
export type ThreadMessage = { kind: 'snapshotTaken' } | { kind: 'progress'; doneBytes: number; totalBytes: number | null } | { kind: 'over'; outcomes: FolderOutcome[] };

/** Not at every piece, because each message costs the other thread a moment. */
const TELL_EVERY_MS = 500;
/** After each piece of 1 MB. Without it the disk is so busy with copies that everyone who saves waits for it. */
const REST_MS = 5;

/*
 * Runs in a thread of its own: reading, checking and encrypting would otherwise hold up everyone who uses the server.
 */
async function main(port: NonNullable<typeof parentPort>, { job, stop }: ThreadInput): Promise<void> {
  const say = (message: ThreadMessage): void => { port.postMessage(message); };
  let [doneBytes, totalBytes, toldAt]: [number, number | null, number] = [0, null, 0];
  const goOn = (): void => { if (Atomics.load(stop, 0) === 1) throw new BackupTrouble('stopped'); };
  const outcomes = await takeRound(job, {
    step: goOn,
    bytes(count) {
      goOn();
      doneBytes += count;
      // Wakes up at once when it has to stop.
      if (count > 0) Atomics.wait(stop, 0, 0, REST_MS);
      if (count === 0 || performance.now() - toldAt < TELL_EVERY_MS) return;
      toldAt = performance.now();
      say({ kind: 'progress', doneBytes, totalBytes });
    },
    expect(count) { totalBytes = (totalBytes ?? 0) + count; },
    snapshotTaken() { say({ kind: 'snapshotTaken' }); },
  });
  say({ kind: 'over', outcomes });
}
if (parentPort) await main(parentPort, workerData as ThreadInput);
