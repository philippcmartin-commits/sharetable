import { createStore } from '../state/store.ts';

interface Page<Entry, Cursor> { entries: readonly Entry[]; next: Cursor | null }
interface Older<Entry, Cursor> extends Page<Entry, Cursor> { isBusy: boolean }
/**
 * The older pages of a log below its first page. They belong to that very page: after another filter or a reload there is a new
 * first page, and what was fetched for the old one, or still comes for it, no longer shows.
 */
export class OlderPages<Entry, Cursor> {
  readonly store = createStore<{ first: Page<Entry, Cursor>; older: Older<Entry, Cursor> } | null>(null);
  readonly #load: (before: Cursor) => Promise<Page<Entry, Cursor>>;
  constructor(load: (before: Cursor) => Promise<Page<Entry, Cursor>>) { this.#load = load; }

  /** Everything below this first page so far. `next`: where the next older page begins, null at the end. */
  below(first: Page<Entry, Cursor> | null): Older<Entry, Cursor> {
    const now = this.store.get();
    return now && now.first === first ? now.older : { entries: [], next: first?.next ?? null, isBusy: false };
  }
  /** One at a time: a second click while a page is on its way does nothing, so no entry comes twice. */
  async more(first: Page<Entry, Cursor>): Promise<void> {
    const before = this.below(first);
    if (before.isBusy || before.next === null) return;
    const show = (older: Older<Entry, Cursor>): void => { if (this.store.get()?.first === first) this.store.set({ first, older }); };
    this.store.set({ first, older: { ...before, isBusy: true } });
    try {
      const page = await this.#load(before.next);
      show({ entries: [...before.entries, ...page.entries], next: page.next, isBusy: false });
    } catch (error) {
      show({ ...before, isBusy: false });
      throw error;
    }
  }
}
