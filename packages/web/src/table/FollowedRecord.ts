import type { ApiRecord, Id } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { live } from '../state/live.ts';
import { KnownRecords } from './KnownRecords.ts';
import type { Known } from './KnownRecords.ts';
import type { OwnValues } from './OwnValues.ts';

/** The record that is open in detail, with all its fields. The list only has those on the screen. `record` undefined: on its way. null: gone or out of sight. */
export interface Followed { id: Id<'record'>; record: Known | null | undefined; error: unknown }

interface State { get: () => Followed | null; set: (followed: Followed | null) => void; /** Answers from before this moment don't count any more. */ validFrom: () => number }
/** Keeps one record at hand with all its fields, whether the list has it or not. */
export class FollowedRecord {
  readonly #place: { baseId: Id<'base'>; tableId: Id<'table'> };
  readonly #state: State;
  readonly #key = Symbol('followed');
  readonly #own: OwnValues;
  #known: KnownRecords;
  constructor(place: { baseId: Id<'base'>; tableId: Id<'table'> }, own: OwnValues, state: State) { this.#place = place; this.#own = own; this.#known = new KnownRecords(own); this.#state = state; }

  get(id: string): Known | undefined { return this.#known.get(id); }
  confirmed(id: string): Known | undefined { return this.#known.confirmed(id); }
  follow(id: Id<'record'> | null): void {
    if ((this.#state.get()?.id ?? null) === id) return;
    this.#known = new KnownRecords(this.#own);
    this.#state.set(id && { id, record: undefined, error: null });
    const isWatched = live.watch(this.#key, id && { ...this.#place, records: new Set([id]) });
    if (id) void isWatched.then(() => { this.reload(); });
  }
  reload(): void { void this.#load(); }
  take(record: ApiRecord, readAt: number): void {
    if (this.#state.get()?.id !== record.id || !this.#known.isNews(record.id, readAt)) return;
    this.#known.set(record, readAt);
    this.#show(record.id as Id<'record'>);
  }
  repaint(id: string): void { if (this.#known.repaint(id)) this.#show(id as Id<'record'>); }
  lose(id: string, readAt: number): void { const now = this.#state.get(); if (now?.id === id && this.#known.lose(id, readAt)) this.#state.set({ ...now, record: null }); }
  close(): void { void live.watch(this.#key, null); }

  #show(id: Id<'record'>): void { this.#state.set({ id, record: this.#known.get(id), error: null }); }
  async #load(): Promise<void> {
    const id = this.#state.get()?.id;
    if (!id) return;
    try {
      const { readAt, ...record } = await call('readRecord', { params: { ...this.#place, recordId: id } });
      if (readAt >= this.#state.validFrom()) this.take(record, readAt); else await this.#load();
    } catch (error) {
      const now = this.#state.get();
      if (now?.id === id) this.#state.set({ ...now, ...(error instanceof ApiError && error.code === 'notFound' ? { record: null } : { error }) });
    }
  }
}
