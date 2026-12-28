/** What was changed, so it can be taken back while it is open. */
export interface History<T> { now: T; past: readonly Change<T>[]; future: readonly Change<T>[] }
/** `label`: what was done, for the button. `value`: how it was before (in `past`) or will be again (in `future`). */
interface Change<T> { value: T; label: string; /** Changes of the same thing shortly after each other are one: a word and not each letter. */ topic: string | null; at: number }

const MOST = 200;
const TOGETHER_MS = 1200;
export const begin = <T>(now: T): History<T> => ({ now, past: [], future: [] });
export function record<T>({ now, past, future }: History<T>, value: T, { label, topic = null, at }: { label: string; topic?: string | null; at: number }): History<T> {
  if (Object.is(now, value)) return { now, past, future };
  const last = past.at(-1);
  // After an undo a change begins anew, or typing on would swallow what is before it.
  if (last && topic !== null && last.topic === topic && at - last.at < TOGETHER_MS && future.length === 0) return { now: value, past: past.with(-1, { ...last, at }), future };
  return { now: value, past: [...past, { value: now, label, topic, at }].slice(-MOST), future: [] };
}
export function undo<T>({ now, past, future }: History<T>): History<T> {
  const last = past.at(-1);
  return last ? { now: last.value, past: past.slice(0, -1), future: [...future, { ...last, value: now, topic: null }] } : { now, past, future };
}
export function redo<T>({ now, past, future }: History<T>): History<T> {
  const next = future.at(-1);
  return next ? { now: next.value, past: [...past, { ...next, value: now }], future: future.slice(0, -1) } : { now, past, future };
}
