import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { basePlace, pathOf } from './place.ts';
import type { Place } from './place.ts';

/** Both load the page anew: nothing that one person's rights brought onto the screen may stay under the other's. */
export async function startViewAs(baseId: Id<'base'>, userId: Id<'user'>, /** Where they begin. */ at: Place = basePlace(baseId)): Promise<void> {
  await call('startViewAs', { params: { baseId }, body: { userId } });
  location.assign(pathOf(at));
}
export async function stopViewAs(): Promise<void> {
  await call('stopViewAs');
  location.reload();
}
