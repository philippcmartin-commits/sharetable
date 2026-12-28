import { useSyncExternalStore } from 'react';

/** A value outside of React that parts of the screen can follow. */
export interface Store<T> { get(): T; set(next: T | ((before: T) => T)): void; subscribe(listener: () => void): () => void }
export function createStore<T>(first: T): Store<T> {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      const after = typeof next === 'function' ? (next as (before: T) => T)(value) : next;
      if (Object.is(after, value)) return;
      value = after;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
/** Draws again when the store has another value. */
export const useStore = <T>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get);
