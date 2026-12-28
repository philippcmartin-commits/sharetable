import { createStore } from '../state/store.ts';

export type RecordPart = 'fields' | 'comments' | 'history';
/** How an open record looks. Stays the same from one record to the next, until the page is loaded again. */
export const recordLook = createStore<{ isWide: boolean; part: RecordPart }>({ isWide: false, part: 'fields' });
export const showPart = (part: RecordPart): void => { recordLook.set((now) => ({ ...now, part })); };
