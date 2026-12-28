import { createStore } from '../state/store.ts';

/** A question on the screen before records are deleted that this person can't bring back. */
export const doomed = createStore<{ count: number; answer: (yes: boolean) => void } | null>(null);
export function sureToDelete(count: number): Promise<boolean> {
  doomed.get()?.answer(false);
  return new Promise((resolve) => { doomed.set({ count, answer: (yes) => { doomed.set(null); resolve(yes); } }); });
}
