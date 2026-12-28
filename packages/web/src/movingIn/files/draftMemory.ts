import type { Id } from '@sharetable/shared';

type ImportId = Id<'import'>;
type Begun = { id: ImportId; workspaceId: Id<'workspace'> };
/** Which draft this tab works on, and which ones this person has begun in this browser. Only IDs: they open nothing for anybody else. */
export interface DraftMemory {
  current(): ImportId | null;
  begin(id: ImportId): void;
  forget(id: ImportId): void;
  /** The one that was begun first, apart from that of this tab. */ oldest(): Begun | null;
}
const MOST = 20;

export function draftMemory(userId: string, workspaceId: Id<'workspace'>, kind: 'csv' | 'zip'): DraftMemory {
  const [own, all] = [`import-${kind}-${userId}-${workspaceId}`, `imports-${userId}`];
  const list = (): Begun[] => {
    try {
      const found: unknown = JSON.parse(localStorage.getItem(all) ?? '[]');
      return Array.isArray(found) ? found.filter((one: Partial<Begun> | null): one is Begun => isImport(one?.id) && typeof one?.workspaceId === 'string') : [];
    } catch { return []; }
  };
  // Without storage a reload begins anew, and nothing else changes.
  const quietly = (work: () => void): void => { try { work(); } catch { /* No storage. */ } };
  const keep = (next: Begun[]): void => { quietly(() => { if (next.length === 0) localStorage.removeItem(all); else localStorage.setItem(all, JSON.stringify(next.slice(-MOST))); }); };
  const current = (): ImportId | null => { try { const id = sessionStorage.getItem(own); return isImport(id) ? id : null; } catch { return null; } };
  return {
    current,
    begin(id) { quietly(() => { sessionStorage.setItem(own, id); }); keep([...list().filter((one) => one.id !== id), { id, workspaceId }]); },
    forget(id) { if (current() === id) quietly(() => { sessionStorage.removeItem(own); }); keep(list().filter((one) => one.id !== id)); },
    oldest: () => list().find(({ id }) => id !== current()) ?? null,
  };
}
const isImport = (id: unknown): id is ImportId => typeof id === 'string' && id.startsWith('imp');
