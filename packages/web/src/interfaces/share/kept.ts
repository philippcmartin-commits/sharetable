import type { Id } from '@sharetable/shared';
import { signedInAs } from '../../state/session.ts';
import { tabStorage } from '../../state/storage.ts';
import type { Draft } from './draft.ts';

const KEPT = 'shareDraft';
interface Kept { interfaceId: Id<'interface'>; userId: Id<'user'>; draft: Draft }
function read(): Kept | null {
  try { return JSON.parse(tabStorage.read(KEPT) ?? 'null') as Kept | null; } catch { return null; }
}
/** A look at the page as a client loads everything anew, and what was entered has to survive that. Only in this tab, for the same person, and once. */
export function keepDraft(interfaceId: Id<'interface'>, draft: Draft): void {
  const userId = signedInAs()?.user.id;
  if (userId) tabStorage.keep(KEPT, JSON.stringify({ interfaceId, userId, draft } satisfies Kept));
}
export function isKept(interfaceId: Id<'interface'>): boolean {
  const kept = read();
  return kept !== null && kept.interfaceId === interfaceId && kept.userId === signedInAs()?.user.id;
}
export function takeDraft(interfaceId: Id<'interface'>): Draft | null {
  const draft = isKept(interfaceId) ? read()?.draft ?? null : null;
  tabStorage.forget(KEPT);
  return draft;
}
