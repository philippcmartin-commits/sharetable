import type { Measure } from './fits.ts';

/** Numbers on their way into one bar. Two of them can be put together, also for an average. */
export class Tally {
  records = 0;
  #count = 0;
  #sum = 0;
  #min: number | string | null = null;
  #max: number | string | null = null;

  /** One record with the values that are measured in it: numbers, or dates as texts in ISO form, which sort like the days they stand for. */
  add(values: readonly (number | string)[]): void {
    this.records += 1;
    for (const value of values) this.#take(1, typeof value === 'number' ? value : 0, value, value);
  }
  merge(other: Tally): void {
    this.records += other.records;
    if (other.#min !== null && other.#max !== null) this.#take(other.#count, other.#sum, other.#min, other.#max);
  }
  #take(count: number, sum: number, min: number | string, max: number | string): void {
    this.#count += count;
    this.#sum += sum;
    if (this.#min === null || min < this.#min) this.#min = min;
    if (this.#max === null || max > this.#max) this.#max = max;
  }

  /** null: there was nothing to measure. */
  measured(how: Measure['how']): number | string | null {
    if (how === 'count') return this.records;
    if (this.#count === 0) return null;
    switch (how) {
      case 'sum': return finite(this.#sum);
      case 'average': return finite(this.#sum / this.#count);
      case 'min': return this.#min;
      case 'max': return this.#max;
    }
  }
  /** For charts, which measure no dates. */
  value(how: Measure['how']): number | null { const value = this.measured(how); return typeof value === 'number' ? value : null; }
}
/** Without the last digits, which are only noise of adding: 0.1 + 0.2. */
const finite = (value: number): number | null => (Number.isFinite(value) ? Number(value.toPrecision(15)) : null);
