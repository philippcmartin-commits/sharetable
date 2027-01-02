import { useEffect } from 'react';
import { isId } from '@toastable/shared';
import type { Id, SessionInfo } from '@toastable/shared';
import type { Place } from '../state/place.ts';
import { useBase } from '../state/places.ts';

export type OpenedId = Id<'table'> | Id<'interface'>;
const MOST = 12;
const keyOf = (userId: string): string => `opened:${userId}`;
/** For a browser that keeps nothing. */
const inMemory = new Map<string, string>();

/** The last ones first. */
export function openedLast(userId: string): OpenedId[] {
  let text = inMemory.get(userId);
  try { text = localStorage.getItem(keyOf(userId)) ?? text; } catch { /* Then what this visit knows. */ }
  try {
    const all: unknown = JSON.parse(text ?? '[]');
    return Array.isArray(all) ? all.filter((one): one is OpenedId => typeof one === 'string' && (isId('table', one) || isId('interface', one))).slice(0, MOST) : [];
  } catch { return []; }
}
export function keepOpened(userId: string, id: OpenedId): void {
  const text = JSON.stringify([id, ...openedLast(userId).filter((one) => one !== id)].slice(0, MOST));
  inMemory.set(userId, text);
  try { localStorage.setItem(keyOf(userId), text); } catch { /* Only for this visit, then. */ }
}
/** Notes each table and each interface that is opened. Not while somebody looks with the eyes of another person. */
export function useKeepOpened({ user, viewingAs }: SessionInfo, place: Place): void {
  const { data } = useBase();
  const first = data?.tables[0]?.id ?? null;
  const id = viewingAs ? null : place.page === 'interface' && !place.isBuilding ? place.interfaceId
    : place.page === 'base' && place.part === 'tables' && data?.id === place.baseId ? place.tableId ?? first : null;
  useEffect(() => { if (id) keepOpened(user.id, id); }, [id, user.id]);
}
