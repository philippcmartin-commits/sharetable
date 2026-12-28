import type { ApiRecord, BaseDescription } from '@sharetable/shared';
import { holdPage } from '../state/leaving.ts';
import { createStore } from '../state/store.ts';
import type { Edit } from './Changes.ts';

interface Place { baseId: string; tableId: string; /** As it was at that moment, because the person can be somewhere else by now. */ base: BaseDescription | null }
/** Someone else was faster: their value, and a way to save the own one all the same. */
export interface Conflict extends Place { id: number; edit: Edit; theirs: ApiRecord | undefined; saveMine: () => Promise<unknown> }
/** One value that couldn't be saved, because the server didn't answer or because it refused what somebody wrote. `key`: record and field. */
export interface Unsaved extends Place { key: string; edit: Edit; fieldId: string; label: string; error: unknown; again: () => Promise<unknown> }
/** What waits for a person: kept outside of the screen where it happened, so that it isn't lost when they go somewhere else. */
export const unsettled = createStore<{ conflicts: readonly Conflict[]; unsaved: readonly Unsaved[] }>({ conflicts: [], unsaved: [] });

let release: (() => void) | null = null;
unsettled.subscribe(() => {
  const { conflicts, unsaved } = unsettled.get();
  if (conflicts.length + unsaved.length > 0) release ??= holdPage(); else { release?.(); release = null; }
});
let last = 0;
/** They are asked about one after the other. */
export const addConflict = (conflict: Omit<Conflict, 'id'>): void => { last += 1; const id = last; unsettled.set((now) => ({ ...now, conflicts: [...now.conflicts, { ...conflict, id }] })); };
export const dropConflict = (conflict: Conflict): void => { unsettled.set((now) => ({ ...now, conflicts: now.conflicts.filter((one) => one !== conflict) })); };
/** At most one for each cell, the newest. */
export const addUnsaved = (one: Unsaved): void => { unsettled.set((now) => ({ ...now, unsaved: [...now.unsaved.filter(({ key }) => key !== one.key), one] })); };
export const dropUnsaved = (keys: readonly string[]): void => {
  if (unsettled.get().unsaved.some(({ key }) => keys.includes(key))) unsettled.set((now) => ({ ...now, unsaved: now.unsaved.filter(({ key }) => !keys.includes(key)) }));
};
/** All of them once more, one after the other. */
export const saveAgain = async (): Promise<void> => { for (const { again } of unsettled.get().unsaved) await again(); };
export const forgetUnsettled = (): void => { unsettled.set({ conflicts: [], unsaved: [] }); };
