import { setTimeout } from 'node:timers/promises';

/** Tests bring one whose time passes at once. */
export interface Clock { now(): number; /** Rejects with the reason of the signal. */ wait(ms: number, signal: AbortSignal): Promise<void> }
export const realClock: Clock = {
  now: () => performance.now(),
  async wait(ms, signal) { try { await setTimeout(ms, undefined, { signal }); } catch (error) { signal.throwIfAborted(); throw error; } },
};

/** So many requests a second, evenly, however many ask at the same time. A pause counts for all of them. */
export class Turns {
  readonly #gapMs: number;
  readonly #clock: Clock;
  #next = -Infinity;
  constructor(perSecond: number, clock: Clock) { this.#gapMs = 1000 / perSecond; this.#clock = clock; }

  async take(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    for (let now = this.#clock.now(); now < this.#next; now = this.#clock.now()) await this.#clock.wait(this.#next - now, signal);
    this.#next = this.#clock.now() + this.#gapMs;
  }
  pause(ms: number): void { this.#next = Math.max(this.#next, this.#clock.now() + ms); }
}
