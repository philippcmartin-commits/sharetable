import type { Accounts } from '../accounts/context.ts';
import { noteForgotten } from '../accounts/forgotten.ts';
import type { Asked } from '../accounts/forgotten.ts';

interface AskedParts { accounts: Accounts; /** Mails wait now. */ send(): void; onError(error: unknown): void }
/** More at once are dropped, or strangers could fill the memory. One round takes them all. */
export const MOST_ASKED = 500;
const [LEAST_MS, MORE_MS] = [1000, 2000];

/**
 * Who asked for a new password on the page to sign in. The request only leaves a line here, so its answer takes the same time for everybody. A little later,
 * after a time that nobody can guess, all of them are looked at together. Only in memory: whoever asked in the last second before the server stops has to ask again.
 */
export class AskedForPassword {
  readonly #parts: AskedParts;
  #waiting: Asked[] = [];
  #timer: NodeJS.Timeout | null = null;
  #isClosed = false;
  constructor(parts: AskedParts) { this.#parts = parts; }

  add(asked: Asked): void {
    if (this.#isClosed || this.#waiting.length >= MOST_ASKED) return;
    this.#waiting.push(asked);
    this.#timer ??= setTimeout(() => { this.look(); }, LEAST_MS + Math.random() * MORE_MS).unref();
  }
  /** At once, for tests. Otherwise the timer calls it. */
  look(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    const { accounts, send, onError } = this.#parts;
    let isDue = false;
    for (const asked of this.#waiting.splice(0)) {
      // The request is long over, so its companions don't belong here.
      try { isDue = accounts.data.alone(() => noteForgotten(accounts, asked)) || isDue; } catch (error) { onError(error); }
    }
    if (isDue) send();
  }
  close(): void { this.#isClosed = true; if (this.#timer) clearTimeout(this.#timer); this.#timer = null; this.#waiting = []; }
}
