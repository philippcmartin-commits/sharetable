import { isId } from '@sharetable/shared';
import type { Id, RightsChange } from '@sharetable/shared';
import { affectedBy, grantedTo, placesWithGrants } from './change.ts';
import type { Affected, Side } from './change.ts';
import type { Reader } from './reader.ts';
import { showsMore, watchedTables } from './ruleChange.ts';

/** People who can do or see something afterwards that they couldn't before, and the other way round. Somebody can be in both. */
export interface Outcome { gaining: Id<'user'>[]; losing: Id<'user'>[] }

/**
 * What a change of a role or a separate permission means for the people behind it. Must be asked before the change is written.
 * Things in the trash count, as in `exceeds`. Two filters that differ count as more and as less, because nobody can say.
 */
export function outcomeOf(reader: Reader, change: Extract<RightsChange, { kind: 'grant' | 'separate' | 'role' }>): Outcome {
  // Only people. `affectedBy` begins with somebody who has nothing but this grant, and the person themselves comes after that.
  const pairs = new Map(affectedBy(reader, change).flatMap((pair) => (isId('user', pair.who) ? [[pair.who, pair] as const] : [])));
  const tables = watchedTables(reader, () => false);
  const hasMore = (more: Side | null, less: Side | null, pair: Affected): boolean => placesWithGrants(pair.before?.person, pair.after?.person).some((scope) => {
    const path = reader.place(scope)?.path;
    if (!path) return false;
    const other = grantedTo(less, path);
    return [...grantedTo(more, path)].some((permission) => !other.has(permission));
  }) || showsMore(tables, more, less);
  const people = [...pairs];
  return {
    gaining: people.filter(([, pair]) => hasMore(pair.after, pair.before, pair)).map(([id]) => id),
    losing: people.filter(([, pair]) => hasMore(pair.before, pair.after, pair)).map(([id]) => id),
  };
}
