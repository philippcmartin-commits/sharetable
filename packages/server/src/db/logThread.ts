import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';

/** `stop`: a number that both threads see. 1: come to an end. */
export interface LogThreadInput { file: string; stop: Int32Array }
/** Pages in the log, and those that aren't moved yet, because they came in the meantime or because a backup still reads the state before them. */
export interface LogMoved { pages: number; left: number }
/** Often enough that the log stays small, and rarely enough that a page that is changed again and again isn't written each time. */
const EVERY_MS = 1000;
/** What others write meanwhile stays in the log. Each time leaves less than the one before. */
const MOST_TIMES = 3;

/*
 * Runs in a thread of its own, with a connection of its own: moves what is in the log beside the database (WAL) into the database. That waits for the disk, but
 * holds up nobody who reads or writes. After each time it says so.
 */
function main(port: NonNullable<typeof parentPort>, { file, stop }: LogThreadInput): void {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 0; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF');
    // Another number after every change by somebody else.
    const version = db.prepare('PRAGMA data_version');
    const move = db.prepare('PRAGMA wal_checkpoint(PASSIVE)');
    let seen: unknown = null;
    do {
      const now = version.get()?.['data_version'];
      if (now === seen) continue;
      let [pages, left] = [0, 0];
      for (let times = 0; times < MOST_TIMES; times += 1) {
        const answer = move.get();
        pages = Number(answer?.['log']);
        left = pages - Number(answer?.['checkpointed']);
        if (left === 0) break;
      }
      seen = now;
      port.postMessage({ pages, left } satisfies LogMoved);
    } while (Atomics.wait(stop, 0, 0, EVERY_MS) === 'timed-out');
  } finally { db.close(); }
}
if (parentPort) main(parentPort, workerData as LogThreadInput);
