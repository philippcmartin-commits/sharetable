import { setImmediate } from 'node:timers/promises';

const [SHORT_MS, LONG_MS] = [10, 30];

/** For a loop whose rounds are short: makes a break once some time has passed since the last one. */
export class Breaks {
  #began = performance.now();
  async maybe(): Promise<void> {
    if (performance.now() - this.#began < SHORT_MS * 2) return;
    await setImmediate();
    this.#began = performance.now();
  }
}

/**
 * How many at once: more while it goes quickly, fewer when it took long, so that everybody else gets their turn. Never fewer than `least`: saving takes
 * some time however little it is, and below that everybody would only wait more often.
 */
export class Pace {
  size: number;
  readonly #most: number;
  readonly #least: number;
  constructor(first: number, most: number, least = 1) { this.size = first; this.#most = most; this.#least = least; }
  /** Does one piece without a break, and makes a break afterwards. */
  async piece<T>(work: (size: number) => T): Promise<T> {
    const began = performance.now();
    const result = work(this.size);
    const took = performance.now() - began;
    if (took < SHORT_MS) this.size = Math.min(this.#most, this.size * 2);
    else if (took > LONG_MS) this.size = Math.max(this.#least, Math.floor(this.size / 2));
    await setImmediate();
    return result;
  }
}
