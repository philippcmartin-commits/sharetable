/**
 * Where each of many rows begins, when their heights are only known after they were drawn. Until then each counts with the same estimate.
 * Differences are kept in a tree of sums, so that 10,000 rows need a few steps and not 10,000.
 */
export class Tops {
  readonly count: number;
  readonly #estimate: number;
  readonly #differences: Float64Array;
  readonly #sums: Float64Array;
  constructor(count: number, estimate: number) {
    this.count = count; this.#estimate = estimate;
    this.#differences = new Float64Array(count); this.#sums = new Float64Array(count + 1);
  }
  get height(): number { return this.topOf(this.count); }
  heightOf(index: number): number { return this.#estimate + (this.#differences[index] ?? 0); }
  topOf(index: number): number {
    let sum = 0;
    for (let at = Math.min(index, this.count); at > 0; at -= at & -at) sum += this.#sums[at] ?? 0;
    return Math.min(index, this.count) * this.#estimate + sum;
  }
  /** Answers with the difference to before. */
  set(index: number, height: number): number {
    if (index < 0 || index >= this.count) return 0;
    const by = height - this.heightOf(index);
    if (by === 0) return 0;
    this.#differences[index] = (this.#differences[index] ?? 0) + by;
    for (let at = index + 1; at <= this.count; at += at & -at) this.#sums[at] = (this.#sums[at] ?? 0) + by;
    return by;
  }
  /** The row at this height, at least the first and at most the last one. -1 if there are none. */
  indexAt(y: number): number {
    let [index, top] = [0, 0];
    for (let step = 2 ** Math.floor(Math.log2(Math.max(1, this.count))); step >= 1; step /= 2) {
      const next = index + step;
      const below = top + step * this.#estimate + (this.#sums[next] ?? 0);
      if (next <= this.count && below <= y) { index = next; top = below; }
    }
    return Math.min(index, this.count - 1);
  }
}
