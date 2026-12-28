import type { Id } from '@sharetable/shared';
import type { LogEntry } from './ports.ts';

/**
 * Lines per minute. The log keeps 50 MB, so without a limit a stranger could push out everything useful within minutes.
 * `errors`: unexpected ones with their stack. They have their own number, so that a flood can't hide them.
 */
export const LINES_PER_MINUTE = { nobody: 60, person: 120, errors: 20 } as const;
const MINUTE = 60_000;

/** One line per request, until someone sends too many. The rest of that minute is only counted, by status, and becomes one line. */
export class RequestLog {
  readonly #write: (entry: LogEntry) => void;
  readonly #now: () => number;
  readonly #counts = new Map<string, { userId: Id<'user'> | null; lines: number; notWritten: Record<string, number> }>();
  readonly #timer: NodeJS.Timeout;
  constructor(write: (entry: LogEntry) => void, now: () => number) {
    this.#write = write;
    this.#now = now;
    this.#timer = setInterval(() => { this.nextMinute(); }, MINUTE);
    this.#timer.unref();
  }

  add(entry: Omit<LogEntry, 'at' | 'notWritten'>): void {
    const kind = entry.error !== undefined ? 'errors' : entry.userId === null ? 'nobody' : 'person';
    const key = kind === 'person' ? String(entry.userId) : kind;
    const count = this.#counts.get(key) ?? { userId: kind === 'person' ? entry.userId : null, lines: 0, notWritten: {} };
    this.#counts.set(key, count);
    if (count.lines < LINES_PER_MINUTE[kind]) {
      count.lines += 1;
      this.#write({ at: this.#at(), ...entry });
    } else count.notWritten[entry.status] = (count.notWritten[entry.status] ?? 0) + 1;
  }
  /** Writes what was only counted, and starts again. */
  nextMinute(): void {
    for (const { userId, notWritten } of this.#counts.values()) {
      if (Object.keys(notWritten).length > 0) this.#write({ at: this.#at(), requestId: '', route: 'too many to list', status: 0, ms: 0, userId, notWritten }); // no text
    }
    this.#counts.clear();
  }
  close(): void { clearInterval(this.#timer); this.nextMinute(); }
  #at(): string { return new Date(this.#now()).toISOString(); }
}
