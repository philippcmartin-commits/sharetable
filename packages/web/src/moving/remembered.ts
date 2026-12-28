import type { Id } from '@sharetable/shared';

/** `told`: the person knows how it ended. */
export interface Remembered { id: Id<'move'>; workspaceId: Id<'workspace'>; told: boolean }

const MOST = 50;
const keyOf = (userId: string): string => `moves-${userId}`;
/** Only while the browser allows no storage. */
let instead: readonly Remembered[] = [];

/** What this person has started or watched in this browser and not put away yet. Only IDs, and of each person on their own. */
export function remembered(userId: string): readonly Remembered[] {
  try { return listFrom(localStorage.getItem(keyOf(userId))); } catch { return instead; }
}
/** Reads again before it writes, because another tab can have changed it. */
export function remember(userId: string, change: (before: readonly Remembered[]) => readonly Remembered[]): void {
  const after = change(remembered(userId)).slice(0, MOST);
  try { if (after.length === 0) localStorage.removeItem(keyOf(userId)); else localStorage.setItem(keyOf(userId), JSON.stringify(after)); } catch { instead = after; }
}
/** Anything can stand there, from an older version too. */
function listFrom(text: string | null): readonly Remembered[] {
  let found: unknown;
  try { found = JSON.parse(text ?? '[]'); } catch { return []; }
  return Array.isArray(found) ? found.filter((one: Partial<Remembered> | null): one is Remembered => typeof one?.id === 'string' && typeof one.workspaceId === 'string' && typeof one.told === 'boolean') : [];
}
