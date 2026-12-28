import type { Breaks } from '../../data/query/turns.ts';

/** Longest time in a row for all runs together. */
const SLICE_MS = 12;

/**
 * Breaks that all runs share. With breaks of their own, four runs would each take their time before anyone else gets a turn. Here only
 * one of them goes on after each break.
 */
export class SharedTurns implements Breaks {
  readonly #waiting: (() => void)[] = [];
  #until = 0;
  due(): boolean { return performance.now() >= this.#until; }
  next(): Promise<void> {
    return new Promise((resolve) => {
      this.#waiting.push(resolve);
      if (this.#waiting.length === 1) setImmediate(this.#goOn);
    });
  }
  readonly #goOn = (): void => {
    this.#until = performance.now() + SLICE_MS;
    this.#waiting.shift()?.();
    if (this.#waiting.length > 0) setImmediate(this.#goOn);
  };
}
