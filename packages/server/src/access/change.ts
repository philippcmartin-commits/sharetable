import { ID_PREFIXES } from '@sharetable/shared';
import type { Id, RightsChange, Scope, ScopedPermission } from '@sharetable/shared';
import type { Principal, RoleGrant, RoleRef, SeparateGrant } from '../data/access/rows.ts';
import { knownPermissions, personIn } from './reader.ts';
import type { Reader } from './reader.ts';
import { rightsOnPath } from './role.ts';
import type { Person, Roles } from './role.ts';

export interface Side { person: Person; roles: Roles }
/**
 * One affected person before and after a change. null: has nothing at that time.
 * `stayed`: what `after` is compared with to see what was taken. Same as `before`, but without groups the person leaves, because leaving is free.
 */
export interface Affected { who: Id<'user'> | Id<'group'>; before: Side | null; stayed: Side | null; after: Side | null }

export const principalOf = (id: Id<'user'> | Id<'group'>): Principal =>
  (id.startsWith(ID_PREFIXES.group) ? { type: 'group', id: id as Id<'group'> } : { type: 'user', id: id as Id<'user'> });
export const samePrincipal = (a: Principal, b: Principal): boolean => a.type === b.type && a.id === b.id;
export const sameScope = (a: Scope | null, b: Scope | null): boolean => a?.level === b?.level && a?.id === b?.id;
export const usersBehind = (reader: Reader, principal: Principal): readonly Id<'user'>[] => (principal.type === 'user' ? [principal.id] : reader.members(principal.id));

/** Everyone the change touches. The status of an account is ignored: a suspended one may be restored later. */
export function affectedBy(reader: Reader, change: RightsChange): Affected[] {
  const { role: roles } = reader;
  switch (change.kind) {
    case 'membership': {
      const before = { person: reader.person(change.userId), roles };
      const after = { person: personIn(reader.store, change.userId, change.groupIds), roles };
      const kept = [...before.person.groupIds].filter((id) => after.person.groupIds.has(id));
      const stayed = kept.length === before.person.groupIds.size ? before
        : kept.length === after.person.groupIds.size ? after : { person: personIn(reader.store, change.userId, kept), roles };
      return [{ who: change.userId, before, stayed, after }];
    }
    // Whoever can act as the person gets all they have. For removing, the same comparison says whether the actor has less.
    case 'account': return [{ who: change.userId, before: null, stayed: null, after: { person: reader.person(change.userId), roles } }];
    case 'grant': {
      const principal = principalOf(change.userOrGroup);
      const same = (grant: RoleGrant): boolean => samePrincipal(grant.principal, principal) && sameScope(grant.scope, change.scope);
      const next: RoleGrant[] = change.to === null ? [] : [{ id: NEW, principal, scope: change.scope, role: change.to as RoleRef }];
      return everyoneBehind(reader, principal, (person) => ({ ...person, roleGrants: [...person.roleGrants.filter((grant) => !same(grant)), ...next] }));
    }
    case 'separate': {
      const principal = principalOf(change.userOrGroup);
      const same = (grant: SeparateGrant): boolean =>
        samePrincipal(grant.principal, principal) && sameScope(grant.scope, change.scope) && grant.permission === change.permission;
      const next: SeparateGrant[] = change.given ? [{ id: NEW, principal, scope: change.scope, permission: change.permission }] : [];
      return everyoneBehind(reader, principal, (person) => ({ ...person, separateGrants: [...person.separateGrants.filter((grant) => !same(grant)), ...next] }));
    }
    case 'role': {
      const now = reader.role(change.roleId);
      if (!now) return [];
      const next = { ...now, permissions: knownPermissions(change.permissions), rank: change.rank ?? now.rank };
      const after: Roles = (ref) => (ref === change.roleId ? next : reader.role(ref));
      const holders = new Map(reader.store.roleGrantsWith(change.roleId).map((grant) => [grant.principal.id, grant.principal]));
      return [...holders.values()].flatMap((principal) => everyoneBehind(reader, principal, (person) => person, after));
    }
  }
}
const NEW = 'graNew' as Id<'grant'>;

/**
 * The people themselves, plus someone who has only what the user or group was given. That second one covers members who
 * join later, invites that are still open, and roles that something else hides today.
 */
function everyoneBehind(reader: Reader, principal: Principal, change: (person: Person) => Person, after: Roles = reader.role): Affected[] {
  const alone: Person = principal.type === 'group' ? personIn(reader.store, null, [principal.id]) : personIn(reader.store, principal.id, []);
  const people = usersBehind(reader, principal).map((id) => [id, reader.person(id)] as const);
  return [[principal.id, alone] as const, ...people].map(([who, person]) => {
    const before: Side = { person, roles: reader.role };
    return { who, before, stayed: before, after: { person: change(person), roles: after } };
  });
}

export const grantedTo = (side: Side | null, path: readonly Scope[]): ReadonlySet<ScopedPermission> => new Set(side ? rightsOnPath(side.person, path, side.roles).granted.keys() : []);

/**
 * Every place with a grant of one of these people. Anywhere else each has what they have one level higher,
 * so these places are enough to find every difference between them.
 */
export function placesWithGrants(...people: (Person | null | undefined)[]): Scope[] {
  const found = new Map<string, Scope>();
  for (const person of people) for (const { scope } of [...(person?.roleGrants ?? []), ...(person?.separateGrants ?? [])]) if (scope) found.set(scope.id, scope);
  return [...found.values()];
}
