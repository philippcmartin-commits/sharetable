import type { Id, RunList, RunSummary } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { isPassing } from '../../api/patiently.ts';
import type { News } from '../../state/live.ts';
import { createStore } from '../../state/store.ts';
import type { Store } from '../../state/store.ts';
import { fitting, inPlace, joined, sameRows, unsure, withFirst } from './newest.ts';
import type { RunFilter, Updates } from './newest.ts';

/** `shown`: what is on the screen. `newest`: what it will be as soon as nothing can jump away under a hand. null: the same. */
interface HistoryState { filter: RunFilter; stage: 'loading' | 'ready' | 'failed'; shown: RunList; newest: RunList | null; error: unknown }
/** The requests this needs, so tests can stand in for the server. */
interface RunServer { list(filter: RunFilter, before: Id<'run'> | null): Promise<RunList>; read(id: Id<'run'>): Promise<RunSummary> }
const NONE: RunList = { runs: [], next: null };
/** Runs can begin and end many times in a second. */
const SOON_MS = 500;
/** Read one by one in one go. The others follow. */
const MOST_READ = 20;

/** The list of runs that is open. It follows what happens, and moves its rows only while nobody has a hand on it. */
export class RunHistory {
  readonly state: Store<HistoryState>;
  readonly #server: RunServer;
  readonly #automationId: Id<'automation'> | null;
  /** Grows with every new beginning. Answers from before don't count. */ #turn = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #isBusy = false;
  #isOld = false;
  #isHeld = false;
  constructor(server: RunServer, automationId: Id<'automation'> | null) {
    this.#server = server; this.#automationId = automationId;
    this.state = createStore<HistoryState>({ filter: 'all', stage: 'loading', shown: NONE, newest: null, error: null });
  }

  open(filter: RunFilter = this.state.get().filter): void {
    this.close();
    this.state.set({ filter, stage: 'loading', shown: NONE, newest: null, error: null });
    void this.#refresh();
  }
  close(): void { this.#turn += 1; clearTimeout(this.#timer); this.#timer = undefined; this.#isBusy = false; this.#isOld = false; }

  hear(news: News): void {
    const isOurs = news.type === 'again' || news.type === 'automationsChanged'
      || (news.type === 'runChanged' && (news.runs.length === 0 || this.#automationId === null || news.runs.some(({ automationId }) => automationId === this.#automationId)));
    if (isOurs) this.#soon();
  }
  /** While somebody points at a row, or has scrolled away from the newest ones. */
  hold(isHeld: boolean): void { this.#isHeld = isHeld; if (!isHeld) this.release(); }
  release(): void { this.state.set((now) => (now.newest ? { ...now, shown: now.newest, newest: null } : now)); }

  async more(): Promise<void> {
    const { filter, shown: { next } } = this.state.get();
    const turn = this.#turn;
    if (next === null) return;
    const page = await this.#server.list(filter, next);
    if (turn !== this.#turn) return;
    this.state.set((now) => {
      // It was asked for twice, or the rows are others by now.
      if (now.shown.next !== next) return now;
      const shown = joined(now.shown, page);
      return { ...now, shown, newest: now.newest && withFirst(shown, now.newest) };
    });
  }

  #soon(): void { this.#timer ??= setTimeout(() => { this.#timer = undefined; void this.#refresh(); }, SOON_MS); }
  async #refresh(): Promise<void> {
    if (this.#isBusy) { this.#isOld = true; return; }
    this.#isBusy = true;
    const turn = this.#turn;
    try {
      const first = await this.#server.list(this.state.get().filter, null);
      const { shown, newest } = this.state.get();
      const all = turn === this.#turn ? unsure([...shown.runs, ...newest?.runs ?? []], first) : [];
      const updates: Updates = new Map((await Promise.all(all.slice(0, MOST_READ).map((one) => this.#read(one)))));
      if (turn !== this.#turn) return;
      this.#take(first, updates);
      if (all.length > MOST_READ) this.#soon();
    } catch (error) {
      if (turn !== this.#turn) return;
      // What was there stays while the server is away. The live connection says when it is back.
      this.state.set((now) => (now.stage === 'ready' && isPassing(error) ? now : { ...now, stage: 'failed', error }));
    } finally {
      if (turn === this.#turn) { this.#isBusy = false; if (this.#isOld) { this.#isOld = false; this.#soon(); } }
    }
  }
  async #read(run: RunSummary): Promise<readonly [Id<'run'>, RunSummary | null]> {
    try { return [run.id, await this.#server.read(run.id)]; } catch (error) {
      if (error instanceof ApiError && error.code === 'notFound') return [run.id, null];
      if (isPassing(error)) return [run.id, run];
      throw error;
    }
  }
  #take(first: RunList, updates: Updates): void {
    this.state.set((now) => {
      if (now.stage !== 'ready') return { ...now, stage: 'ready', shown: first, newest: null, error: null };
      const known = new Map([...first.runs, ...[...updates.values()].filter((one) => one !== null)].map((one) => [one.id, one]));
      const newest = fitting(withFirst(now.newest ?? now.shown, first), updates, now.filter);
      const shown = inPlace(now.shown, known);
      const isSame = sameRows(shown, newest);
      if (isSame || !this.#isHeld || shown.runs.length === 0) return { ...now, shown: newest, newest: null };
      return { ...now, shown, newest };
    });
  }
}
