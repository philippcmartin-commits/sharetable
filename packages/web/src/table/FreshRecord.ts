/** Where the person is at a record: its cell is chosen in the grid, or it is open in detail. */
type Way = 'chosen' | 'open';

/**
 * The record that somebody has just made. It stays in the list until they leave it, also when the filter or the search would hide it:
 * an empty one hardly ever fits, and nobody can fill in what is out of sight.
 */
export class FreshRecord {
  #id: string | null = null;
  #way: Way = 'chosen';
  /** The way there takes a moment. Before that nobody can leave it. */ #isReached = false;
  readonly #onLeft: () => void;
  constructor(onLeft: () => void) { this.#onLeft = onLeft; }
  get id(): string | null { return this.#id; }
  /** `way`: how the person gets to it. Only on the same way can they leave it. */
  made(id: string, way: Way): void { this.#id = id; this.#way = way; this.#isReached = false; }
  /** The person is here now. null: nowhere. */
  at(id: string | null, way: Way): void {
    if (this.#id === null || way !== this.#way) return;
    if (id === this.#id) this.#isReached = true; else if (this.#isReached) { this.#id = null; this.#onLeft(); }
  }
  /** They asked for other records. */
  forget(): void { this.#id = null; }
}
