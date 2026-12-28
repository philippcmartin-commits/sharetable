import type { MovePhase, MoveProblem } from '@sharetable/shared';

/** Work that can't go on. `stopped`: somebody wanted that, or the server stops. */
export class MoveEnded extends Error {
  readonly why: MoveProblem | 'stopped';
  constructor(why: MoveProblem | 'stopped') { super(`This move has ended: ${why}`); this.name = 'MoveEnded'; this.why = why; } // no text
}

/** How far the work is, for the person who waits. Every piece of work asks `check` first, so a stop is noticed within one piece. */
export class Progress {
  phase: MovePhase | null = null;
  done = 0;
  total = 0;
  readonly #stopping = new AbortController();

  /** For work that waits, for example for another server. Its reason is the `MoveEnded`. */ get signal(): AbortSignal { return this.#stopping.signal; }
  begin(phase: MovePhase, total = 0): void { this.check(); this.phase = phase; this.done = 0; this.total = total; }
  add(count: number): void { this.done += count; }
  stop(): void { this.#stopping.abort(new MoveEnded('stopped')); }
  check(): void { this.signal.throwIfAborted(); }
}
