import { setImmediate } from 'node:timers/promises';
import { AppError, newId, speech } from '@sharetable/shared';
import type { Id, MoveKind, MoveProblem, MoveState } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import { savedAlone } from '../../db/together.ts';
import { inLanguage } from '../../language/inLanguage.ts';
import { apart } from '../automations/progress.ts';
import type { RecordStore } from '../records/store.ts';
import { missing } from '../structure/request.ts';
import { BrokenParcel } from './parcel/source.ts';
import { MoveEnded, Progress } from './progress.ts';
import { addMove, movesOf, readMove, setEnded, setMoveReady, setRunning } from './rows.ts';
import type { Made, NewMove, StoredMove } from './rows.ts';

/** Of the whole installation. In one workspace it is always one at a time. */
const AT_ONCE = 2;
/** Somebody who starts more than this without waiting has made a mistake. */
const MOST_WAITING = 20;

/** `ready` has to be called inside the last transaction of the work, so that the move is over at the very moment its result is there. */
export type MoveWork = (job: { progress: Progress; ready(made: Made): void }) => Promise<void>;
interface Job extends NewMove { progress: Progress; isRunning: boolean; work: MoveWork; over: (why: MoveProblem | 'stopped' | null) => void; done: Promise<MoveProblem | 'stopped' | null> }

/** Work on whole bases, one after the other. One for the whole server. */
export class Moves {
  readonly #store: RecordStore;
  readonly #onError: (error: unknown) => void;
  readonly #jobs = new Map<Id<'move'>, Job>();
  #closed = false;
  constructor(store: RecordStore, onError: (error: unknown) => void) { this.#store = store; this.#onError = onError; }

  /** Answers at once. `done` never fails and says how it ended: null is well. */
  start(move: Omit<NewMove, 'id'>, work: MoveWork): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    if (this.#closed) throw new AppError('busy', 'The server is about to stop. Try again in a moment.', { retryAfter: 10 });
    if (move.userId !== null && [...this.#jobs.values()].filter((job) => job.userId === move.userId).length >= MOST_WAITING) {
      throw new AppError('busy', 'You have already started many of these. Wait until some are done.', { retryAfter: 60 });
    }
    const { promise, resolve } = Promise.withResolvers<MoveProblem | 'stopped' | null>();
    // It can begin long after the request, but what it has to name is named in the language of whoever asked.
    const { language } = speech();
    const job: Job = { ...move, id: newId('move'), progress: new Progress(), isRunning: false, work: (made) => inLanguage(language, () => work(made)), over: resolve, done: promise };
    // Together with the entry in the audit log, if a request started it.
    inTransaction(this.#store.db, () => { addMove(this.#store.db, job, this.#now()); });
    this.#jobs.set(job.id, job);
    this.#next();
    return { id: job.id, done: promise };
  }
  /** Of one person. Somebody else's is as unknown as one that never was. */
  read(userId: Id<'user'> | null, id: Id<'move'>): MoveState {
    const found = userId && readMove(this.#store.db, userId, id);
    if (!found) throw missing();
    return this.#state(found);
  }
  list(userId: Id<'user'> | null, workspaceId: Id<'workspace'>): MoveState[] { return userId ? movesOf(this.#store.db, userId, workspaceId).map((one) => this.#state(one)) : []; }
  /** Stops at the next piece, and what is there is removed then. One that is over stays as it is. */
  stop(userId: Id<'user'> | null, id: Id<'move'>): MoveState {
    this.read(userId, id);
    this.#stop(this.#jobs.get(id));
    return this.read(userId, id);
  }
  /** Before the server stops: ends everything and waits until it is cleaned up. */
  async close(): Promise<void> {
    this.#closed = true;
    for (const job of this.#jobs.values()) this.#stop(job);
    await this.settled();
  }
  async settled(): Promise<void> { while (this.#jobs.size > 0) await Promise.all([...this.#jobs.values()].map(({ done }) => done)); }

  #now(): string { return new Date(this.#store.nowMs).toISOString(); }
  #state(stored: StoredMove): MoveState {
    const progress = stored.status === 'running' ? this.#jobs.get(stored.id)?.progress : undefined;
    // Which base it will be is nobody's business before it is one.
    const isKnown = stored.status === 'ready' || (['snapshot', 'export', 'table'] as MoveKind[]).includes(stored.kind);
    return { ...stored, baseId: isKnown ? stored.baseId : null, phase: progress?.phase ?? null, done: progress?.done ?? 0, total: progress?.total ?? 0 };
  }
  #stop(job: Job | undefined): void {
    if (!job) return;
    job.progress.stop();
    if (!job.isRunning) this.#end(job, 'stopped');
  }
  #next(): void {
    for (const job of this.#jobs.values()) {
      const running = [...this.#jobs.values()].filter((one) => one.isRunning);
      if (this.#closed || running.length >= AT_ONCE) return;
      if (job.isRunning || running.some((one) => one.workspaceId === job.workspaceId)) continue;
      job.isRunning = true;
      void apart(() => this.#run(job));
    }
  }
  /** Never throws. */
  async #run(job: Job): Promise<void> {
    const { db } = this.#store;
    let isReady = false;
    try {
      // The answer to the request goes out first.
      await setImmediate();
      setRunning(db, job.id);
      job.progress.check();
      await job.work({ progress: job.progress, ready: (made) => { job.progress.check(); setMoveReady(db, job.id, made, this.#now()); isReady = true; } });
      if (!isReady) throw new Error('The work ended without a result');
      this.#over(job, null);
    } catch (error) {
      const why = problemOf(error);
      if (why === 'serverError') this.#report(error);
      this.#end(job, why);
    }
  }
  #end(job: Job, why: MoveProblem | 'stopped'): void {
    try { savedAlone(() => { setEnded(this.#store.db, job.id, why, this.#now()); }); } catch (error) { this.#report(error); }
    this.#over(job, why);
  }
  #over(job: Job, why: MoveProblem | 'stopped' | null): void {
    this.#jobs.delete(job.id);
    job.over(why);
    this.#next();
  }
  #report(error: unknown): void { try { this.#onError(error); } catch { /* Reporting must not stop the server. */ } }
}

const SQLITE_FULL = 13;
function problemOf(error: unknown): MoveProblem | 'stopped' {
  if (error instanceof MoveEnded) return error.why;
  if (error instanceof BrokenParcel) return 'broken';
  const { code, errcode } = error as { code?: string; errcode?: number };
  if (code === 'ENOSPC' || errcode === SQLITE_FULL) return 'noSpace';
  // Everything was allowed when it began. So meanwhile a right or a place is gone.
  return error instanceof AppError && (error.code === 'notFound' || error.code === 'notAllowed') ? 'changed' : 'serverError';
}
