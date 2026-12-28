import { BUILT_IN_ROLES, phrase, t } from '@sharetable/shared';
import type { Id, Reason, Said, Scope, ScopedPermission } from '@sharetable/shared';
import { asValue } from '../language/said.ts';
import type { RoleGrant, RoleRef, SeparateGrant } from '../data/access/rows.ts';

/** Someone and every grant that names them or one of their groups. userId null: stands for a group without looking at its members. */
export interface Person {
  userId: Id<'user'> | null;
  groupIds: ReadonlySet<Id<'group'>>;
  roleGrants: readonly RoleGrant[];
  separateGrants: readonly SeparateGrant[];
}
export interface RoleInfo { ref: RoleRef; name: string; rank: number; permissions: ReadonlySet<ScopedPermission> }
/** null: a role that no longer exists. It counts as a role without any permission. */
export type Roles = (ref: RoleRef) => RoleInfo | null;

/** What grants give someone in one place, before tokens and "view as this user" cut it down. */
interface PlaceRights {
  /** A role other than "No access" applies. Only then do separate permissions count. */ open: boolean;
  /** The roles that decide: one, or several of the same rank. */ roles: readonly RoleRef[];
  granted: ReadonlyMap<ScopedPermission, readonly Reason[]>;
  /** The deciding role, for "why not". */ reasons: readonly Reason[];
}

const at = (scope: Scope) => (grant: { scope: Scope | null }): boolean => grant.scope?.level === scope.level && grant.scope.id === scope.id;

/**
 * The grants that decide in a place. `path` goes from the workspace down to it.
 * 1. The lowest level with a grant replaces those above. 2. On one level the highest rank applies, equal ranks together.
 * 3. "No access" given directly shuts the person out of its level and everything below. From there on only roles
 *    given directly to them count, group grants no longer do.
 */
export function decidingGrants(person: Person, path: readonly Scope[], roles: Roles): readonly RoleGrant[] {
  let shutOut = false;
  let deciding: readonly RoleGrant[] = [];
  for (const scope of path) {
    const here = person.roleGrants.filter(at(scope));
    const direct = here.find((grant) => grant.principal.type === 'user');
    if (direct?.role === 'none') shutOut = true;
    if (shutOut) { if (direct) deciding = [direct]; continue; }
    if (here.length === 0) continue;
    const rank = (grant: RoleGrant): number => roles(grant.role)?.rank ?? 0;
    const highest = Math.max(...here.map(rank));
    deciding = here.filter((grant) => rank(grant) === highest);
  }
  return deciding;
}

const BUILT_IN: ReadonlySet<string> = new Set(BUILT_IN_ROLES);
type Given = Pick<RoleGrant, 'principal' | 'scope'>;
/** As it stands after "on". */
const PLACES: Record<Scope['level'], Said> = {
  workspace: phrase('the workspace|on', {}), base: phrase('the base|on', {}), interface: phrase('the interface|on', {}), table: phrase('the table|on', {}),
};
function roleText({ principal, scope }: Given, role: RoleInfo | null | 'none'): string {
  const [direct, place] = [principal.type === 'user', PLACES[scope.level]];
  if (role === 'none') return direct ? t('No access on {place}, given directly', { place }) : t('No access on {place}, given to a group', { place });
  // Built-in roles have names of ours, and all others are called as somebody has called them.
  const name = role === null ? phrase('deleted role', {}) : BUILT_IN.has(role.ref) ? asValue(role.name) : role.name;
  return direct ? t('Role "{name}" on {place}, given directly', { name, place }) : t('Role "{name}" on {place}, given to a group', { name, place });
}
function permissionText({ principal, scope }: Given): string {
  const place = PLACES[scope.level];
  return principal.type === 'user' ? t('Permission on {place}, given directly', { place }) : t('Permission on {place}, given to a group', { place });
}

export function rightsOnPath(person: Person, path: readonly Scope[], roles: Roles): PlaceRights {
  const deciding = decidingGrants(person, path, roles);
  const granted = new Map<ScopedPermission, Reason[]>();
  const add = (permission: ScopedPermission, reason: Reason): void => { granted.set(permission, [...(granted.get(permission) ?? []), reason]); };
  const reasons = deciding.map((grant): Reason => ({ text: roleText(grant, grant.role === 'none' ? 'none' : roles(grant.role)), level: grant.scope.level, grantId: grant.id }));
  deciding.forEach((grant, i) => roles(grant.role)?.permissions.forEach((permission) => add(permission, reasons[i]!)));
  const open = deciding.some((grant) => grant.role !== 'none' && roles(grant.role) !== null);
  if (open) {
    for (const scope of path) {
      for (const grant of person.separateGrants.filter(at(scope))) {
        add(grant.permission as ScopedPermission, { text: permissionText({ ...grant, scope }), level: scope.level, grantId: grant.id });
      }
    }
  }
  return {
    open, granted, roles: deciding.map((grant) => grant.role),
    reasons: reasons.length > 0 ? reasons : [{ text: t('No role here or above'), level: 'default' }],
  };
}

/** users.manage and settings.manage. They belong to no place, so "No access" somewhere doesn't touch them. */
export function installationGrants(person: Person, permission: string): readonly SeparateGrant[] {
  return person.separateGrants.filter((grant) => grant.scope === null && grant.permission === permission);
}
