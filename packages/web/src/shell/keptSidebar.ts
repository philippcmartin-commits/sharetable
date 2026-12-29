const keyOf = (userId: string): string => `sidebar:${userId}`;
/** For a browser that keeps nothing. */
const inMemory = new Map<string, string>();

/** Whether this person has closed the sidebar in this browser. On a small screen it is always closed at first, so that isn't kept. */
export function isSidebarClosed(userId: string): boolean {
  try { return (localStorage.getItem(keyOf(userId)) ?? inMemory.get(userId)) === 'closed'; } catch { return inMemory.get(userId) === 'closed'; }
}
export function keepSidebar(userId: string, isOpen: boolean): void {
  const value = isOpen ? 'open' : 'closed';
  inMemory.set(userId, value);
  try { localStorage.setItem(keyOf(userId), value); } catch { /* Only for this visit, then. */ }
}
