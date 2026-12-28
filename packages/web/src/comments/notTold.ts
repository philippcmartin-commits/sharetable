import { list, tCount } from '@sharetable/shared';
import type { SavedComment } from '@sharetable/shared';
import { say } from '../parts/Toasts.tsx';

/** A mention that reaches nobody would be waited on in vain. */
export function tellNotTold({ notTold }: SavedComment): void {
  if (notTold.length === 0) return;
  const names = list(notTold.map(({ name }) => name));
  say(tCount(notTold.length, '{names} can\'t see this record and was not told.', '{names} can\'t see this record and were not told.', { names }), { bad: true });
}
