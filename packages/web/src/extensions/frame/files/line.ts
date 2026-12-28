import type { ReadAttachment } from '@sharetable/shared';

const AT_ONCE = 3;
/** Of what is fetched. An extension that wants more waits, so it can't keep a slow connection busy for itself. */
const MOST = { files: 60, bytes: 80_000_000, windowMs: 10_000 } as const;
/** A file that takes longer has no preview. */
const PATIENCE_MS = 30_000;

/** Files that one extension wants drawn, one after the other. */
export class DrawingLine {
  readonly #waiting: { bytes: number; begin: () => Promise<void> }[] = [];
  readonly #end = new AbortController();
  #running = 0;
  #window = { began: 0, files: 0, bytes: 0 };
  #timer: ReturnType<typeof setTimeout> | undefined;

  add<T>({ size }: Pick<ReadAttachment, 'size'>, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.#waiting.push({ bytes: size, begin: async () => {
        const own = new AbortController();
        const stop = (): void => { own.abort(new Error('ended')); };
        const late = setTimeout(stop, PATIENCE_MS);
        this.#end.signal.addEventListener('abort', stop);
        // Not every step hears the signal, so nobody waits for the work itself.
        const isOver = new Promise<never>((_, fail) => { own.signal.addEventListener('abort', () => { fail(own.signal.reason as Error); }); });
        try { resolve(await Promise.race([work(own.signal), isOver])); } catch (error) { reject(error as Error); } finally {
          clearTimeout(late);
          this.#end.signal.removeEventListener('abort', stop);
        }
      } });
      this.#next();
    });
  }
  #next(): void {
    const now = Date.now();
    if (now - this.#window.began >= MOST.windowMs) this.#window = { began: now, files: 0, bytes: 0 };
    for (let first = this.#waiting[0]; first && this.#running < AT_ONCE && !this.#end.signal.aborted; first = this.#waiting[0]) {
      if (this.#window.files >= MOST.files || this.#window.bytes + first.bytes > MOST.bytes) {
        this.#timer ??= setTimeout(() => { this.#timer = undefined; this.#next(); }, this.#window.began + MOST.windowMs - now);
        return;
      }
      this.#waiting.shift();
      this.#window.files += 1;
      this.#window.bytes += first.bytes;
      this.#running += 1;
      void first.begin().finally(() => { this.#running -= 1; this.#next(); });
    }
  }
  /** The extension is gone, so nobody hears of what still waits. */
  close(): void { clearTimeout(this.#timer); this.#waiting.length = 0; this.#end.abort(); }
}
