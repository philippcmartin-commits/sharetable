import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Outcome } from '../outcome.ts';
import type { Check } from './check.ts';

/** Whoever gets something by it is told, except whoever gives it. News of what the grant was before are gone for everyone it changes something for. */
export function tellOf({ store, userId, at }: Check, grantId: Id<'grant'>, { gaining, losing }: Outcome): void {
  for (const id of losing) store.removeAccessNews(id, grantId);
  for (const id of gaining) if (id !== userId) store.saveAccessNews(id, { id: newId('notification'), grantId, by: userId, at });
}
