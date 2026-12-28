import type { Actor, Cause, Door, FilterGroup, Id, TableAccess } from '@sharetable/shared';

/**
 * What the data layer gets instead of a user: the finished result of all access rules for one request.
 * The access service builds it. No function of the data layer that reads or writes records works without one.
 */
export interface Gate {
  readonly actor: Actor;
  /** The one the request came through. Whatever is remembered between two requests of one person belongs to it, see `doorQuery`. */ readonly door: Door;
  /** The same person at the same moment through another door. */ through(door: Door): Gate;
  /** Whose eyes count for "current user": the signed-in person, or the one an admin views as. null: nobody. */
  readonly userId: Id<'user'> | null;
  /** Members of the groups this person is in, including themselves. */ readonly usersInMyGroups: ReadonlySet<Id<'user'>>;
  /** True for read tokens and "view as this user". Every write is refused, whatever the permissions say. */ readonly readOnly: boolean;
  /** Written into every event this request causes. */ readonly cause: Cause;
  /** Never throws. A table out of reach has no permissions and no fields. */ table(tableId: Id<'table'>): TableAccess;
  /** Whether this person can be found by name and written into a user field of the base. Someone who is in the cell already may stay. */ mayName(userId: Id<'user'>, baseId: Id<'base'>): boolean;
  /** Whether this person works in the base, so that names of others may stand beside what they did. false: with an interface only they know nobody. */ knowsPeople(baseId: Id<'base'>): boolean;
  /** Records of this table when they appear as links elsewhere. null: they don't appear at all. */ asLinks(tableId: Id<'table'>): LinkSight | null;
}
/** The door as an address names it, empty for the base. The same text means the same door. */
export function doorQuery(door: Door): string {
  if (door.via === 'base') return '';
  return `page=${door.pageId}${door.item === undefined ? '' : `&item=${door.item}`}${door.draft ? '&draft=1' : ''}`;
}
export interface LinkSight {
  /** As in TableAccess: null means all. */ recordFilters: readonly FilterGroup[] | null;
  /** false: linked records are shown without their name. */ nameReadable: boolean;
}
