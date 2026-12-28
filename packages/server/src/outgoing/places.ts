/** A few places for many who want one. Whoever comes first gets the next one. */
export class Places {
  readonly #most: () => number;
  readonly #waiting: (() => void)[] = [];
  #taken = 0;
  /** `most` is asked each time, because it can be a setting. */
  constructor(most: () => number) { this.#most = most; }

  /** Resolves with the way to give the place back. Rejects with the reason of the signal if that comes first. */
  async take(signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (this.#taken < this.#most() && this.#waiting.length === 0) this.#taken += 1;
    else {
      await new Promise<void>((resolve, reject) => {
        const stop = (): void => { this.#waiting.splice(this.#waiting.indexOf(go), 1); reject(signal.reason as Error); };
        const go = (): void => { signal.removeEventListener('abort', stop); this.#taken += 1; resolve(); };
        this.#waiting.push(go);
        signal.addEventListener('abort', stop, { once: true });
      });
    }
    let isBack = false;
    return () => {
      if (isBack) return;
      isBack = true;
      this.#taken -= 1;
      while (this.#taken < this.#most() && this.#waiting.length > 0) this.#waiting.shift()?.();
    };
  }
}
