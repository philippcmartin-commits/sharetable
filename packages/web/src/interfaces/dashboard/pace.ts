/** Many records can change in a row, and each time the server would go through all of them again. */
const REST_MS = 700;
/** Where that takes long, the server gets twice as much time for everybody else, but nobody waits longer than this for the next answer. */
const MOST_REST_MS = 10_000;

/** Does `work` again after changes: never twice at the same time, never too often, and always once more after the last change. */
export class Pace {
  readonly #work: () => Promise<void>;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #tookMs = 0;
  #isRunning = false;
  /** Something changed while it was running. */ #isDue = false;
  #isOver = false;
  constructor(work: () => Promise<void>) { this.#work = work; }

  soon(): void {
    if (this.#isOver) return;
    if (this.#isRunning) { this.#isDue = true; return; }
    this.#timer ??= setTimeout(() => { this.#timer = undefined; this.now(); }, Math.min(Math.max(REST_MS, 2 * this.#tookMs), MOST_REST_MS));
  }
  now(): void {
    if (this.#isOver) return;
    if (this.#isRunning) { this.#isDue = true; return; }
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#isRunning = true;
    const start = performance.now();
    void this.#work().finally(() => {
      this.#tookMs = performance.now() - start;
      this.#isRunning = false;
      if (this.#isDue) { this.#isDue = false; this.soon(); }
    });
  }
  stop(): void { this.#isOver = true; clearTimeout(this.#timer); }
}
