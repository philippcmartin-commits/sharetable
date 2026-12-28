import { Worker } from 'node:worker_threads';
import type { FolderOutcome, RoundJob } from './round.ts';
import type { ThreadInput, ThreadMessage } from './thread.ts';

export interface RunningRound { /** Never fails because of a folder, only if the thread itself breaks. */ over: Promise<FolderOutcome[]>; /** Resolves when it has cleaned up. */ stop(): Promise<void> }
interface Heard { onProgress(doneBytes: number, totalBytes: number | null): void; onSnapshotTaken(): void }
/** A disk that doesn't answer any more can hold the thread for ever. What it leaves behind has no valid name, and the next round removes it. */
const LONGEST_STOP_MS = 10_000;

/** One round in a thread of its own. `thread`: the file of `thread.ts`, which lies elsewhere in the program that is built. */
export function runRound(job: RoundJob, thread: string, { onProgress, onSnapshotTaken }: Heard): RunningRound {
  const stop = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(thread, { workerData: { job, stop } satisfies ThreadInput });
  const ended = new Promise<void>((resolve) => { worker.once('exit', () => { resolve(); }); });
  const over = new Promise<FolderOutcome[]>((resolve, reject) => {
    worker.on('message', (message: ThreadMessage) => {
      if (message.kind === 'progress') onProgress(message.doneBytes, message.totalBytes);
      else if (message.kind === 'snapshotTaken') onSnapshotTaken();
      else resolve(message.outcomes);
    });
    worker.once('error', reject);
    // After the last message, so a round that came to its end has resolved already.
    worker.once('exit', () => { reject(new Error('The thread that makes backups ended early')); });
  });
  over.catch(() => undefined);
  return {
    over,
    async stop() {
      Atomics.store(stop, 0, 1);
      Atomics.notify(stop, 0);
      const timer = setTimeout(() => { void worker.terminate(); }, LONGEST_STOP_MS);
      await Promise.race([ended, new Promise<void>((resolve) => { setTimeout(resolve, LONGEST_STOP_MS + 1000).unref(); })]);
      clearTimeout(timer);
    },
  };
}
