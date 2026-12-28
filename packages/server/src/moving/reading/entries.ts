import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { LeftOut } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';

/** The list for the parcel. If something had no place in it any more, its last place says so. */
export function entriesOf({ entries, more }: Pick<Leftovers, 'entries' | 'more'>, where: string): LeftOut[] {
  const without = more + Math.max(0, entries.length - PARCEL_LIMITS.left);
  if (without === 0) return entries;
  const kept = entries.slice(0, PARCEL_LIMITS.left - 1);
  return [...kept, { where: where.slice(0, 1000), what: 'other', how: 'missing', why: phrase('There was more than this list can hold'), count: more + entries.length - kept.length }];
}
