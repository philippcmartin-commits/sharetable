import { useEffect } from 'react';
import { compareVersions } from '@sharetable/shared';
import type { InstalledVersion, SessionInfo } from '@sharetable/shared';
import { createStore, useStore } from '../state/store.ts';

const keyOf = (userId: string): string => `whatsNew:${userId}`;
/** Counts up when something was seen, so that the dot goes everywhere at once. */
const looks = createStore(0);
/** For a browser that keeps nothing. */
const inMemory = new Map<string, string>();

/** Whether the version that runs brought something this person hasn't seen in this browser. `last`: the newest version they saw; null: this browser knows of none. */
export function isNewTo({ version, isUpdate }: InstalledVersion, last: string | null): boolean {
  if (version === null) return false;
  return last === null ? isUpdate : compareVersions(version, last) > 0;
}
function lastSeen(userId: string): string | null {
  try { return localStorage.getItem(keyOf(userId)) ?? inMemory.get(userId) ?? null; } catch { return inMemory.get(userId) ?? null; }
}
/** From now on this person has seen what the version brought that runs. An older version that comes back changes nothing. */
export function sawNews({ user, installed, viewingAs }: SessionInfo): void {
  if (viewingAs || !installed?.version) return;
  const last = lastSeen(user.id);
  if (last !== null && compareVersions(installed.version, last) <= 0) return;
  inMemory.set(user.id, installed.version);
  try { localStorage.setItem(keyOf(user.id), installed.version); } catch { /* Only for this visit, then. */ }
  looks.set((times) => times + 1);
}
export const hasNews = ({ user, installed, viewingAs }: SessionInfo): boolean => installed !== null && viewingAs === null && isNewTo(installed, lastSeen(user.id));
/** Whether the dot is shown. */
export function useNews(info: SessionInfo): boolean {
  useStore(looks);
  const isNew = hasNews(info);
  // Whoever begins with this version is told about the next one.
  useEffect(() => { if (!isNew) sawNews(info); }, [info, isNew]);
  return isNew;
}
