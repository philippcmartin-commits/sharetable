import { t } from '@toastable/shared';
import type { ClickState, Id } from '@toastable/shared';
import { ApiError } from '../api/ApiError.ts';
import { isPassing } from '../api/patiently.ts';
import { createStore } from '../state/store.ts';
import type { Store } from '../state/store.ts';

export interface ButtonPlace { baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'>; fieldId: Id<'field'> }
/** `sent`: the server hasn't answered yet. `already`: the click before is still running, or was only a moment ago. */
export type Shown = 'sent' | ClickState['status'] | 'already';
/** The requests this needs, so tests can stand in for the server. */
export interface ClickServer { /** null: it is done already. */ click(place: ButtonPlace): Promise<Id<'run'> | null>; read(place: ButtonPlace, runId: Id<'run'>): Promise<ClickState> }
const FIRST_MS = 250;
const MOST_MS = 2000;
/** How long a button shows how it went. */ export const STAYS_MS = 4000;
export const clickKey = ({ recordId, fieldId }: Pick<ButtonPlace, 'recordId' | 'fieldId'>): string => `${recordId} ${fieldId}`;

/** What the clicked buttons are doing. It lives outside of the cells, because a row that scrolls away is drawn anew when it comes back. */
export class Clicks {
  readonly shown: Store<ReadonlyMap<string, Shown>> = createStore<ReadonlyMap<string, Shown>>(new Map());
  readonly #server: ClickServer;
  readonly #tell: (message: string) => void;
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(server: ClickServer, tell: (message: string) => void) { this.#server = server; this.#tell = tell; }

  async click(place: ButtonPlace): Promise<void> {
    const key = clickKey(place);
    const now = this.shown.get().get(key);
    if (now === 'sent' || now === 'waiting' || now === 'running') return;
    this.#show(key, 'sent');
    try {
      const runId = await this.#server.click(place);
      if (runId === null) { this.#end(key, 'done'); return; }
      this.#show(key, 'waiting');
      this.#later(key, FIRST_MS, () => { void this.#follow(place, runId, FIRST_MS); });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'alreadyRunning') { this.#end(key, 'already'); return; }
      this.#show(key, null);
      this.#tell(error instanceof Error ? error.message : t('Something went wrong.'));
    }
  }
  async #follow(place: ButtonPlace, runId: Id<'run'>, wait: number): Promise<void> {
    const key = clickKey(place);
    try {
      const { status } = await this.#server.read(place, runId);
      if (status === 'done' || status === 'failed') { this.#end(key, status); return; }
      this.#show(key, status);
    } catch (error) {
      // While the server is away the run goes on.
      if (!isPassing(error)) { this.#end(key, 'failed'); return; }
    }
    const next = Math.min(MOST_MS, wait * 1.5);
    this.#later(key, next, () => { void this.#follow(place, runId, next); });
  }
  #end(key: string, how: 'done' | 'failed' | 'already'): void { this.#show(key, how); this.#later(key, STAYS_MS, () => { this.#show(key, null); }); }
  #later(key: string, ms: number, work: () => void): void { clearTimeout(this.#timers.get(key)); this.#timers.set(key, setTimeout(() => { this.#timers.delete(key); work(); }, ms)); }
  #show(key: string, how: Shown | null): void {
    clearTimeout(this.#timers.get(key));
    this.shown.set((before) => { const next = new Map(before); if (how === null) next.delete(key); else next.set(key, how); return next; });
  }
}
