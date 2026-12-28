import { AppError } from '@sharetable/shared';
import type { Actor, Id, PeopleAnswer, Scope } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import type { Breaks } from '../data/moving/pace.ts';
import { rightsAt } from './decide.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { accountOf, whoIs } from './who.ts';
import type { Who } from './who.ts';

/** For sharing. The caller has checked that the person manages access somewhere. */
export const everyone = (store: AccessStore): PeopleAnswer => ({ users: store.namedUsers(), groups: store.namedGroups() });

/** Who can be chosen in this base. The same people as `knownIn`. */
export function peopleInBase(store: AccessStore, actor: Actor, baseId: Id<'base'>): PeopleAnswer {
  const reader = createReader(store);
  const who = whoIs(reader, actor);
  const known = knownIn(reader, who, baseId);
  if (!known) throw new AppError('notFound', 'Not found');
  return { users: store.namedUsers().filter((user) => known(user.id)), groups: managesAccess(reader, who, baseId) ? store.namedGroups() : [] };
}

/**
 * The one rule for whom somebody can choose, find by name or write into a user field of this base. People who manage access know everyone.
 * Others know those who have a role on the base or one of its tables. null: without such a role, for example with an interface only,
 * they know nobody but themselves, so clients don't see each other. What the server does itself is not limited.
 */
export function knownIn(reader: Reader, who: Who, baseId: Id<'base'>): ((userId: Id<'user'>) => boolean) | null {
  const base = { level: 'base', id: baseId } as const;
  if (!reader.livePlace(base) || !worksIn(reader, who, base)) return null;
  if (who.fixed) return (userId) => !['removed', null].includes(reader.store.userStatus(userId));
  if (managesAccess(reader, who, baseId)) return (userId) => reader.store.userStatus(userId) === 'active';
  return (userId) => worksIn(reader, accountOf(reader, userId), base);
}

/**
 * How many active people have a role on the base or on one of its tables, each once, whether they got it themselves or through a group. Those are the
 * people that `knownIn` gives to somebody who works there. Only for a number that may be a moment old, because others get their turn in between.
 */
export async function countPeople(store: AccessStore, baseId: Id<'base'>, breaks: Breaks): Promise<number> {
  const reader = createReader(store);
  const base = { level: 'base', id: baseId } as const;
  const grants = [...reader.livePlace(base)?.path ?? [], ...store.tablesOf(baseId).map((id): Scope => ({ level: 'table', id }))].flatMap((scope) => store.roleGrantsAt(scope));
  // Nobody has a role without a grant, so nobody else has to be looked at.
  const people = new Set(grants.flatMap(({ principal }) => (principal.type === 'user' ? [principal.id] : reader.members(principal.id))));
  let count = 0;
  for (const id of people) {
    if (worksIn(reader, accountOf(reader, id), base)) count += 1;
    await breaks.maybe();
  }
  return count;
}

/**
 * Whom somebody knows in any base of a workspace, for matching the people of a base that moves in there. Whoever manages access in the workspace itself knows
 * everyone, just as in the list for sharing.
 */
export function knownInWorkspace(store: AccessStore, actor: Actor, workspaceId: Id<'workspace'>): (userId: Id<'user'>) => boolean {
  const reader = createReader(store);
  const who = whoIs(reader, actor);
  if (rightsAt(reader, who, { level: 'workspace', id: workspaceId })?.has('access.manage')) return (userId) => store.userStatus(userId) === 'active';
  const known = store.basesOf(workspaceId).flatMap((id) => knownIn(reader, who, id) ?? []);
  return (userId) => userId === who.person?.userId || known.some((knows) => knows(userId));
}

const managesAccess = (reader: Reader, who: Who, id: Id<'base'>): boolean => rightsAt(reader, who, { level: 'base', id })?.has('access.manage') === true;
const worksIn = (reader: Reader, who: Who, base: Scope & { level: 'base' }): boolean => rightsAt(reader, who, base)?.open === true
  || reader.store.tablesOf(base.id).some((id) => reader.livePlace({ level: 'table', id }) !== null && rightsAt(reader, who, { level: 'table', id })?.open === true);
