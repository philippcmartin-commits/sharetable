import type { PageView } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { isPassing } from '../api/patiently.ts';

/** A page on the screen and what has become of it. `key`: which one it is. */
export interface KeptPage {
  key: string; /** null: on its way, or nothing for this person. */ page: PageView | null; error: unknown;
  /** Taken back, deleted, or closed for this person since. `page` is from before then, for as long as somebody is in the middle of something. */ isGone: boolean;
  /** It is another one now. It isn't taken over while something on the screen would get lost. */ newer: PageView | null;
}
export const noPage = (key: string): KeptPage => ({ key, page: null, error: null, isGone: false, newer: null });
const isGoneFor = (error: unknown): boolean => error instanceof ApiError && (error.code === 'notFound' || error.code === 'notAllowed');

export function withPage(before: KeptPage, page: PageView, isWriting: boolean): KeptPage {
  const fresh = { ...before, error: null, isGone: false };
  if (!before.page) return { ...fresh, page, newer: null };
  // The same as before, so nothing on the screen has to be drawn anew.
  if (JSON.stringify(before.page) === JSON.stringify(page)) return { ...fresh, newer: null };
  // Any difference counts, also another right: a field that can't be changed any more takes the editor away, and what is written in it.
  return isWriting ? { ...fresh, newer: page } : { ...fresh, page, newer: null };
}
export function withError(before: KeptPage, error: unknown, isWriting: boolean): KeptPage {
  if (isGoneFor(error)) return { ...before, page: isWriting ? before.page : null, newer: null, isGone: true, error };
  // While the server is away, what is there stays.
  return before.page && isPassing(error) ? before : { ...before, error };
}
/** Whether readers should hear that the page in front of them is another one now. A renamed field alone isn't worth a word, and builders know what they do. */
export const isWorthAWord = (before: PageView | null, now: PageView | null): boolean =>
  before !== null && now !== null && !('revision' in now) && JSON.stringify(before.config) !== JSON.stringify(now.config);
