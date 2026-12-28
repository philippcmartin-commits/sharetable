import { Worker } from 'node:worker_threads';
import { emptyOwedLog, oweEmptyLog } from './open.ts';
import type { Database } from './open.ts';
import type { LogMoved, LogThreadInput } from './logThread.ts';

/** Pages. 80 MB: only if the thread doesn't keep up, for example on a very slow disk. */
const AT_LATEST = 20_000;
/** What SQLite does by itself. */
const USUAL = 1000;
/**
 * SQLite begins the log anew when a transaction finds that everything in it was moved. While somebody writes without a pause that never happens, because
 * something came since the thread was done. So from this many pages on the last few are moved here.
 */
const LONG = 4000;
const FEW = 500;
/** A backup or another program, such as one that looks for viruses, can keep the log from being emptied. Then it is tried again, whether anybody writes or not. */
const AGAIN_MS = 2000;

/**
 * Every now and then the log beside the database has to be moved into it. SQLite does that within the next transaction, and everybody waits 50 to 90 ms. With
 * this a thread does it (`logThread.ts`; `thread` is where that file is). If the thread fails, it is as before. `stop` before the database is closed.
 */
export function moveLogInThread(db: Database, thread: string, onError: (error: unknown) => void): { stop(): Promise<void> } {
  const file = db.location();
  if (!file) return { stop: async () => {} };
  const stop = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(thread, { workerData: { file, stop } satisfies LogThreadInput });
  const ended = new Promise<void>((resolve) => { worker.once('exit', () => { resolve(); }); });
  worker.on('message', ({ pages, left }: LogMoved) => {
    if (!db.isOpen || db.isTransaction) return;
    emptyOwedLog(db);
    if (pages > LONG && left < FEW) db.exec('PRAGMA wal_checkpoint(PASSIVE)');
  });
  oweEmptyLog(db);
  const again = setInterval(() => { if (db.isOpen && !db.isTransaction) emptyOwedLog(db); }, AGAIN_MS);
  again.unref();
  worker.once('error', (error) => { onError(error); if (db.isOpen) db.exec(`PRAGMA wal_autocheckpoint = ${USUAL}`); });
  db.exec(`PRAGMA wal_autocheckpoint = ${AT_LATEST}`);
  return { stop: async () => { clearInterval(again); Atomics.store(stop, 0, 1); Atomics.notify(stop, 0); await ended; } };
}
