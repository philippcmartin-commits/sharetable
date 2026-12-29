import type { Id, OpenedView } from '@toastable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { enterByLink, leaveLink } from '../../api/linkWay.ts';
import { live } from '../../state/live.ts';
import { createStore } from '../../state/store.ts';

/** `closed`: unknown, over, switched off, or it has a password. The server doesn't say which, so neither can the page. */
/** Several changes in a row are shown elsewhere together. */ const REST_MS = 700;
type Opening = { state: 'loading' | 'closed' } | { state: 'failed'; error: unknown } | { state: 'open' } & Omit<OpenedView, 'pass'>;

/** What came for a password lives as long as the tab, so that loading the page again doesn't ask for it. All secrets begin alike, so the end tells them apart. */
const keyOf = (secret: string): string => `view ${secret.slice(-8)}`; // no text
const keptPass = (secret: string): string | null => { try { return sessionStorage.getItem(keyOf(secret)); } catch { return null; } };
function keepPass(secret: string, pass: string | null): void {
  try { if (pass === null) sessionStorage.removeItem(keyOf(secret)); else sessionStorage.setItem(keyOf(secret), pass); } catch { /* Only until the page is loaded again, then. */ }
}
const isClosed = (error: unknown): boolean => error instanceof ApiError && (error.code === 'notFound' || error.code === 'invalidRequest');

/** One look at an interface by link, from opening it until the page is closed. */
export class Visit {
  readonly state = createStore<Opening>({ state: 'loading' });
  /** Stands for the base and the interface in everything that shows a page. */ readonly handle: Id<'base'>;
  readonly #link: { secret: string; pass: string | null; onDoubt: () => void; onWritten: () => void };
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isLooking = false;
  #isOver = false;

  constructor(secret: string) {
    this.#link = { secret, pass: keptPass(secret), onDoubt: () => { void this.lookAgain(); }, onWritten: () => { this.#showSoon(); } };
    this.handle = enterByLink(this.#link);
  }
  async open(): Promise<void> {
    this.#put({ state: 'loading' });
    try { this.#take(await this.#ask({})); } catch (error) { this.#put(isClosed(error) ? { state: 'closed' } : { state: 'failed', error }); }
  }
  /** Fails with what the server says, which is the same for a wrong password and for a link that is over. */
  async enter(password: string): Promise<void> { this.#take(await this.#ask({ password })); }
  /** Whether it is still open, and with which pages. What can pass by itself, like a server that starts again, leaves the page as it is. false: it is over. */
  async lookAgain(): Promise<boolean> {
    if (this.#isLooking || this.state.get().state !== 'open') return this.state.get().state === 'open';
    this.#isLooking = true;
    try { this.#take(await this.#ask({ again: true })); } catch (error) {
      if (isClosed(error)) { keepPass(this.#link.secret, null); this.#link.pass = null; this.#put({ state: 'closed' }); }
    } finally { this.#isLooking = false; }
    return this.state.get().state === 'open';
  }
  leave(): void { this.#isOver = true; clearTimeout(this.#timer); leaveLink(this.handle); }
  /** What was changed here is there at once. A list beside it, a sum or another page only learn of it by asking. */
  #showSoon(): void { clearTimeout(this.#timer); if (!this.#isOver) this.#timer = setTimeout(() => { live.againByLink(); }, REST_MS); }

  #ask(more: { password?: string; again?: boolean }): Promise<OpenedView> {
    const { secret, pass } = this.#link;
    return call('openView', { body: { secret, ...(pass === null ? {} : { pass }), ...more } });
  }
  #take({ pass, ...view }: OpenedView): void {
    this.#link.pass = pass;
    keepPass(this.#link.secret, pass);
    const now = this.state.get();
    const next = { state: 'open', ...view } as const;
    if (JSON.stringify(now) !== JSON.stringify(next)) this.#put(next);
  }
  #put(next: Opening): void { if (!this.#isOver) this.state.set(next); }
}
