import type { TableDescription, ViewConfig, ViewDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { holdPage } from '../state/leaving.ts';
import { loadBase } from '../state/places.ts';
import { createStore } from '../state/store.ts';
import type { Store } from '../state/store.ts';
import { withoutGone } from './viewFields.ts';

interface DraftState<C extends ViewConfig = ViewConfig> { config: C; /** Differs from what is saved. */ isChanged: boolean;
  /** Changes that only this person sees, because they may not save them. They stay their own, also if they may later, until they say otherwise. */ isOwn: boolean;
  error: unknown }
const SAVE_AFTER_MS = 600;

/** Whether changes of this person are saved in the view, for everyone who uses it. */
export const maySave = (table: TableDescription, view: ViewDescription): boolean =>
  view.state === 'complete' && !view.locked && (view.personal || table.permissions.includes('view.manage'));

/** The settings of the open view while they are changed. Whoever may not save sees their own changes until they open another view. */
export class ViewDraft<C extends ViewConfig = ViewConfig> {
  readonly state: Store<DraftState<C>>;
  readonly #place: { baseId: string; tableId: string };
  #view: ViewDescription;
  #maySave: boolean;
  #fields: TableDescription['fields'];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #saving: Promise<void> = Promise.resolve();
  #isClosed = false;
  /** What was changed here since the last saving. */ readonly #mine = new Set<string>();
  /** While something isn't saved yet, the browser asks before it closes the page. */ #release: (() => void) | null = null;
  constructor(baseId: string, table: TableDescription, view: ViewDescription, config: C) {
    this.#place = { baseId, tableId: table.id }; this.#view = view; this.#maySave = maySave(table, view); this.#fields = table.fields;
    this.state = createStore<DraftState<C>>({ config, isChanged: false, isOwn: false, error: null });
  }
  /** Newer settings from the server. Own changes that aren't saved yet stay. */
  update(table: TableDescription, view: ViewDescription, config: C): void {
    this.#view = view; this.#maySave = maySave(table, view); this.#fields = table.fields;
    const { isChanged, isOwn, config: now } = this.state.get();
    if (!isChanged) { if (JSON.stringify(config) !== JSON.stringify(now)) this.#settle(config); return; }
    // The view was locked, or the right was taken away, before this was saved.
    if (!this.#maySave && !isOwn) { this.#stop(); this.state.set((state) => ({ ...state, isOwn: true })); }
    this.#join(config);
  }
  change(changes: Partial<C>): void {
    for (const key of Object.keys(changes)) this.#mine.add(key);
    this.state.set(({ config, isOwn }) => ({ config: { ...config, ...changes }, isChanged: true, isOwn: isOwn || !this.#maySave, error: null }));
    if (this.state.get().isOwn) return;
    this.#saveSoon();
    this.#release ??= holdPage(() => { this.save(); });
  }
  #saveSoon(): void { clearTimeout(this.#timer); this.#timer = setTimeout(() => { this.save(); }, SAVE_AFTER_MS); }
  /** Back to what is saved. */
  reset(): void { this.#stop(); if (this.#view.config) this.#settle(this.#view.config as C); }
  /** What still waits is saved now, but nothing that only this person has seen. */
  close(): void { this.#isClosed = true; const { isChanged, isOwn } = this.state.get(); if (this.#maySave && isChanged && !isOwn) this.save(); else this.#stop(); }
  /** For everyone who uses the view. */
  save(): void {
    clearTimeout(this.#timer);
    this.#release ??= holdPage();
    this.state.set((state) => ({ ...state, isOwn: false }));
    const { config } = this.state.get();
    this.#saving = this.#saving.then(async () => {
      try {
        // Only what this changes. Somebody else can have given the view another name or locked it meanwhile.
        await call('updateView', { params: { ...this.#place, viewId: this.#view.id }, body: { config: withoutGone(config, this.#fields) as never } });
        await loadBase();
        if (this.state.get().config === config) { this.#stop(); this.#settle(config); }
      } catch (error) { this.state.set((state) => ({ ...state, error })); if (this.#isClosed) this.#stop(); }
    });
  }
  /** Somebody else has saved the view meanwhile. What wasn't changed here is theirs now, or saving would undo it. */
  #join(theirs: C): void {
    const { config, isOwn, error } = this.state.get();
    const joined = { ...theirs, ...Object.fromEntries(Object.entries(config).filter(([key]) => this.#mine.has(key))) } as C;
    if (Object.entries(joined).every(([key, value]) => JSON.stringify(value) === JSON.stringify(config[key as keyof C]))) return;
    this.state.set((state) => ({ ...state, config: joined }));
    if (!isOwn && error === null) this.#saveSoon();
  }
  #settle(config: C): void { this.#mine.clear(); this.state.set({ config, isChanged: false, isOwn: false, error: null }); }
  #stop(): void { clearTimeout(this.#timer); this.#release?.(); this.#release = null; }
}
