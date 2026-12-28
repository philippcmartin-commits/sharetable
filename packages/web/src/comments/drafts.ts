import { newKey } from '../api/newKey.ts';
import { holdPage } from '../state/leaving.ts';
import { signedInAs } from '../state/session.ts';
import { createStore, useStore } from '../state/store.ts';
import type { Draft } from './mentioning.ts';

/** `before`: for changing a comment, what it said when one began. */
interface KeptDraft extends Draft { before?: string }
const NOTHING: KeptDraft = { text: '', people: [] };
/** What was begun and not sent stays while the tab is open, whatever is on the screen. Each person has their own. The place is a record, a thread to answer, or `editing(comment)`. */
const drafts = createStore<ReadonlyMap<string, KeptDraft>>(new Map());
const keyOf = (place: string): string => `${signedInAs()?.user.id ?? ''} ${place}`;
export const editing = (commentId: string): string => `edit ${commentId}`; // no text

export const keptDraft = (place: string): KeptDraft => drafts.get().get(keyOf(place)) ?? NOTHING;
export const useDraft = (place: string): KeptDraft => useStore(drafts).get(keyOf(place)) ?? NOTHING;
/** Whether somebody is writing in one of these places. */
export const useIsWriting = (places: readonly string[]): boolean => { const all = useStore(drafts); return places.some((place) => all.has(keyOf(place))); };
export const hasChanged = ({ text, before = '' }: KeptDraft): boolean => text !== before && (before !== '' || text.trim() !== '');
export function keepDraft(place: string, draft: KeptDraft): void {
  const key = keyOf(place);
  drafts.set((all) => {
    const next = new Map(all);
    // A comment that is being changed can be empty for a moment.
    if (draft.before === undefined && draft.text.trim() === '') next.delete(key); else next.set(key, draft);
    return next;
  });
}
export const dropDraft = (place: string): void => { drafts.set((all) => { const next = new Map(all); next.delete(keyOf(place)); return next; }); };

let release: (() => void) | null = null;
drafts.subscribe(() => {
  if ([...drafts.get().values()].some(hasChanged)) release ??= holdPage(); else { release?.(); release = null; }
});

const tries = new Map<string, { text: string; key: string }>();
/** The same key as long as the same text is sent from the same place: if the answer got lost, the comment is there already. */
export function keyFor(place: string, text: string): string {
  const last = tries.get(keyOf(place));
  if (last?.text === text) return last.key;
  const key = newKey();
  tries.set(keyOf(place), { text, key });
  return key;
}
/** It has arrived. The same text again is another comment. */
export const arrived = (place: string): void => { tries.delete(keyOf(place)); };
