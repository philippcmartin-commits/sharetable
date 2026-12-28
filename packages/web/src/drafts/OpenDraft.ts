import { t } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { isPassing } from '../api/patiently.ts';
import { holdPage } from '../state/leaving.ts';
import { createStore } from '../state/store.ts';
import type { Store } from '../state/store.ts';
import { begin, record, redo, undo } from './history.ts';
import type { History } from './history.ts';
import { sameContent } from './sameContent.ts';

/** What the server says about something that is changed in a draft. The revision goes up with every change. */
interface Revised { revision: number | string }
export interface DraftState<Draft, View extends Revised> {
  /** As the server has it. Its `problems` belong to the last draft that was saved. */ view: View; history: History<Draft>;
  /** `waiting`: changed, and saved in a moment. */ saving: 'saved' | 'waiting' | 'saving' | 'failed'; error: unknown;
  /** What somebody else has saved in the meantime. Nothing is saved until the person has chosen. */ conflict: View | null;
}
/** The two requests this needs, so tests can stand in for the server. */
export interface DraftServer<Draft, View extends Revised> { read(): Promise<View>; save(draft: Draft, ifRevision: View['revision']): Promise<View> }
interface DraftKind<Draft, View> {
  /** Where the draft stands in the answers of the server. */ draftOf: (view: View) => Draft;
  /** A change could not be saved before or after it was closed. */ onLost?: (() => void) | undefined;
  /** After a refusal: the same without what was refused, which is then saved. null: the refusal is shown. */ without?: (error: unknown, draft: Draft, stored: Draft) => Draft | null;
  /** The rest was saved without what was refused. */ onLeftOut?: () => void;
}
const SAVE_AFTER_MS = 500;
const AGAIN_MS = 5000;

/** Something that is open in an editor. Every change is saved by itself, one request after the other, and can be taken back. */
export class OpenDraft<Draft, View extends Revised> {
  readonly state: Store<DraftState<Draft, View>>;
  readonly #server: DraftServer<Draft, View>;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #work: Promise<void> = Promise.resolve();
  #isClosed = false;
  /** While something isn't saved, the browser asks before it closes the page. */ #release: (() => void) | null = null;
  readonly #kind: DraftKind<Draft, View>;
  constructor(view: View, server: DraftServer<Draft, View>, kind: DraftKind<Draft, View>) {
    this.#server = server; this.#kind = kind;
    this.state = createStore<DraftState<Draft, View>>({ view, history: begin(kind.draftOf(view)), saving: 'saved', error: null, conflict: null });
  }
  get draft(): Draft { return this.state.get().history.now; }

  /** `topic`: changes of the same thing, such as letters in one field, are taken back together. */
  change(next: Draft | ((draft: Draft) => Draft), label: string, topic: string | null = null): void {
    const { history } = this.state.get();
    this.#put(record(history, typeof next === 'function' ? (next as (draft: Draft) => Draft)(history.now) : next, { label, topic, at: Date.now() }));
  }
  undo(): string | null { const label = this.state.get().history.past.at(-1)?.label ?? null; this.#put(undo(this.state.get().history)); return label; }
  redo(): string | null { const label = this.state.get().history.future.at(-1)?.label ?? null; this.#put(redo(this.state.get().history)); return label; }

  /** Something newer from the server, after a live message or an answer. What isn't saved here stays; saving it will notice the difference. */
  update(view: View): void {
    const { saving, view: known, history } = this.state.get();
    // An answer that was on its way while something newer was saved.
    if (Number(view.revision) < Number(known.revision)) return;
    if (saving !== 'saved') { if (view.revision === known.revision) this.#set({ view }); return; }
    // Undo would silently take back what somebody else has done, so it begins anew.
    const draft = this.#kind.draftOf(view);
    this.#set(sameContent(draft, history.now) ? { view } : { view, history: begin(draft) });
  }
  /** Theirs is shown and the own one is one "Undo" away, so nothing is lost. */
  takeTheirs(): void {
    const { conflict, history } = this.state.get();
    if (!conflict) return;
    this.#settle();
    this.#set({ view: conflict, conflict: null, saving: 'saved', error: null, history: record(history, this.#kind.draftOf(conflict), { label: t('taking their version'), at: Date.now() }) });
  }
  keepMine(): void {
    const { conflict } = this.state.get();
    if (conflict) void this.insist();
  }
  /** Saves what waits. true: the server has exactly what is on the screen. Publishing and testing need that first. */
  async flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    if (this.state.get().saving === 'waiting' || this.state.get().saving === 'failed') this.#work = this.#work.then(() => this.#save(true));
    await this.#work;
    const { saving, conflict } = this.state.get();
    // Something was changed while the request was on its way.
    if (saving === 'waiting' && !conflict) return this.flush();
    return saving === 'saved' && !conflict;
  }
  /** Saves what is here, whatever has become of it on the server. Also when it isn't on the screen any more. */
  insist(): Promise<boolean> {
    const { conflict } = this.state.get();
    if (conflict) this.#set({ view: conflict, conflict: null });
    return this.flush();
  }
  /** It is on the screen. While developing, React closes and opens everything once. */
  open(): void { this.#isClosed = false; }
  /** What is changed after that, with the "Undo" of a message that is still there, is saved at once. */
  async close(): Promise<void> {
    this.#isClosed = true;
    const isSaved = await this.flush();
    clearTimeout(this.#timer);
    this.#settle();
    if (!isSaved) this.#kind.onLost?.();
  }

  /** Saved instead of what is on the screen, after a refusal. "Undo" goes on from there. */
  replace(make: (draft: Draft, stored: Draft) => Draft): Promise<boolean> { this.#replace(make(this.draft, this.#kind.draftOf(this.state.get().view))); return this.flush(); }

  #replace(now: Draft): void { this.#set({ history: { ...this.state.get().history, now }, saving: 'waiting', error: null }); }
  #set(next: Partial<DraftState<Draft, View>>): void { this.state.set((state) => ({ ...state, ...next })); }
  #settle(): void { this.#release?.(); this.#release = null; }
  #put(history: History<Draft>): void {
    if (Object.is(history.now, this.draft)) { this.#set({ history }); return; }
    this.#set({ history, saving: 'waiting', error: null });
    this.#release ??= holdPage(() => { void this.flush(); });
    if (this.#isClosed) void this.close(); else this.#later(SAVE_AFTER_MS);
  }
  #later(ms: number): void { clearTimeout(this.#timer); this.#timer = setTimeout(() => { void this.flush(); }, ms); }
  async #save(mayRetry: boolean, mayLeaveOut = true): Promise<void> {
    const { view, history: { now }, conflict, saving } = this.state.get();
    // Two asked for it, and the first request has brought everything along.
    if (conflict || saving === 'saved') return;
    this.#set({ saving: 'saving', error: null });
    try {
      const saved = await this.#server.save(now, view.revision);
      const isNewest = Object.is(now, this.draft);
      if (isNewest) this.#settle();
      this.#set({ view: saved, saving: isNewest ? 'saved' : 'waiting' });
    } catch (error) {
      const { draftOf } = this.#kind;
      const rest = mayLeaveOut ? this.#kind.without?.(error, this.draft, draftOf(this.state.get().view)) ?? null : null;
      if (rest !== null) {
        this.#replace(rest);
        await this.#save(mayRetry, false);
        if (this.state.get().saving !== 'failed') this.#kind.onLeftOut?.();
        return;
      }
      if (!(error instanceof ApiError) || error.code !== 'conflict') { this.#fail(error); return; }
      try {
        const theirs = await this.#server.read();
        // Only the name, the order or what is live is another one. That is no reason to ask.
        if (!sameContent(draftOf(theirs), draftOf(view)) && !sameContent(draftOf(theirs), this.draft)) { this.#set({ conflict: theirs, saving: 'waiting' }); return; }
        this.#set({ view: theirs });
        if (mayRetry) await this.#save(false, mayLeaveOut); else this.#fail(error);
      } catch (failed) { this.#fail(failed); }
    }
  }
  #fail(error: unknown): void {
    this.#set({ saving: 'failed', error });
    if (isPassing(error) && !this.#isClosed) this.#later(AGAIN_MS);
  }
}
