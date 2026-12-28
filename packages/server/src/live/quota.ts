import type { Id } from '@sharetable/shared';
import type { LiveOptions } from './limits.ts';

const MINUTE_MS = 60_000;

/** What a person may ask for in a minute, over all their connections. A new connection doesn't start a new minute. */
export class Quota {
  readonly #limits: Pick<LiveOptions, 'messagesPerMinute' | 'recordsPerMinute'>;
  readonly #minutes = new Map<Id<'user'>, { start: number; messages: number; records: number }>();
  constructor(limits: Pick<LiveOptions, 'messagesPerMinute' | 'recordsPerMinute'>) { this.#limits = limits; }

  /** One message, before it is read. false: too many. */
  message(userId: Id<'user'>): boolean { return (this.#minuteOf(userId).messages += 1) <= this.#limits.messagesPerMinute; }
  /** The records it names. Each has to be looked up. */
  records(userId: Id<'user'>, count: number): boolean { return (this.#minuteOf(userId).records += count) <= this.#limits.recordsPerMinute; }
  tidy(): void { for (const [userId, { start }] of this.#minutes) if (performance.now() - start >= MINUTE_MS) this.#minutes.delete(userId); }

  #minuteOf(userId: Id<'user'>) {
    let minute = this.#minutes.get(userId);
    if (!minute || performance.now() - minute.start >= MINUTE_MS) this.#minutes.set(userId, minute = { start: performance.now(), messages: 0, records: 0 });
    return minute;
  }
}
