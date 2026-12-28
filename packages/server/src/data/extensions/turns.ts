import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';

/** A preview is only worth something as long as no newer one is asked for. */
interface Wish { userId: Id<'user'>; kind: 'preview' | 'publish' }
interface Waiting extends Wish { begin(): void; refuse(error: AppError): void }

/** Whose work is next, where each takes long: one at a time for each person and one more that waits, so nobody takes the places of all others. */
export class Turns {
  readonly #atOnce: number;
  readonly #mostWaiting: number;
  readonly #running = new Set<Id<'user'>>();
  /** In the order they came. */ readonly #waiting: Waiting[] = [];
  constructor({ atOnce, mostWaiting }: { atOnce: number; mostWaiting: number }) { this.#atOnce = atOnce; this.#mostWaiting = mostWaiting; }

  async run<T>(wish: Wish, work: () => Promise<T>): Promise<T> {
    await this.#turn(wish);
    try { return await work(); } finally { this.#running.delete(wish.userId); this.#next(); }
  }
  /** Whoever waits either has something running, or all places are taken. So a free place is for whoever comes. */
  #turn(wish: Wish): Promise<void> {
    const { userId } = wish;
    if (this.#running.size < this.#atOnce && !this.#running.has(userId)) { this.#running.add(userId); return Promise.resolve(); }
    const at = this.#waiting.findIndex((one) => one.userId === userId);
    const before = this.#waiting[at];
    if (before?.kind === 'publish') throw new AppError('conflict', 'You are publishing an extension already. Try again when that is done');
    if (!before && this.#waiting.length >= this.#mostWaiting) throw new AppError('busy', 'Many extensions are being translated right now. Try again in a moment', { retryAfter: 10 });
    return new Promise<void>((begin, refuse) => {
      // The newer one takes over the place in the line.
      if (before) this.#waiting[at] = { ...wish, begin, refuse }; else this.#waiting.push({ ...wish, begin, refuse });
      before?.refuse(new AppError('conflict', 'A newer one of yours took the place of this preview'));
    });
  }
  #next(): void {
    const at = this.#waiting.findIndex(({ userId }) => !this.#running.has(userId));
    const [one] = at >= 0 && this.#running.size < this.#atOnce ? this.#waiting.splice(at, 1) : [];
    if (one) { this.#running.add(one.userId); one.begin(); }
  }
}
