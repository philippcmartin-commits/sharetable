import { newId } from '@sharetable/shared';
import type { Id, IdKind, Scope, ScopedPermission } from '@sharetable/shared';
import type { RoleGrant, RoleRef, RulePrincipal } from '../data/access/rows.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { SealedRights } from '../data/moving/snapshots/sealedRights.ts';
import { usersBehind } from './change.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { rightsOnPath } from './role.ts';
import type { Person } from './role.ts';

interface Restored {
  from: Id<'base'>; to: Id<'base'>; /** Whoever makes the copy. Its Owner, if they have in the old base all that an Owner has. */ starter: Id<'user'>; sealed: SealedRights; now: string;
  /** The new ID of something old. */ renew<K extends IdKind>(kind: K, old: Id<K>): Id<K>; /** Filters with new IDs. */ inside(value: unknown): unknown;
}

/**
 * A restored base is a copy next to the old one, and everybody with a role on the workspace can open it. So that nobody finds in the copy what is closed to them in
 * the old one, it gets the rules of today, and whoever has less inside the old base than on the workspace gets no more in the copy.
 * Nobody gets more than the workspace gives them. Inside the transaction that opens the base.
 * Limits that mean nothing today move too: of a group that somebody joins later, of somebody whose role on the workspace comes or rises later.
 */
export function limitRestored(store: AccessStore, restored: Restored): void {
  const named = copyRules(store, restored);
  const { from, to, starter, sealed, now, renew } = restored;
  const reader = createReader(store);
  const old = reader.place({ level: 'base', id: from });
  const workspace = old?.path[0];
  if (!workspace) return;
  // A new base has an Owner, whoever that is. The data of an old one must not come with rights that its Owners never gave them.
  const held = rightsOnPath(reader.person(starter), old.path, reader.role).granted;
  const isOwner = [...permissionsOf(reader, ['owner'])].every((permission) => held.has(permission));
  if (!isOwner) for (const { id, principal } of store.roleGrantsAt({ level: 'base', id: to })) if (principal.type === 'user' && principal.id === starter) store.removeRoleGrant(id);
  const made: RoleGrant[] = [];
  const give = (principal: RoleGrant['principal'], scope: Scope, role: RoleRef): void => {
    const grant = { id: newId('grant'), principal, scope, role };
    made.push(grant);
    store.saveRoleGrant(grant, starter, now);
  };
  const base = { path: old.path, copy: { level: 'base', id: to } as Scope, grants: store.roleGrantsAt({ level: 'base', id: from }) };
  /** What is inside and has roles of its own: today's, or those from when it was still there. */
  const inside = [...sealed.tables.map((id) => [{ level: 'table', id }, { level: 'table', id: renew('table', id) }] as const),
    ...sealed.interfaces.map((id) => [{ level: 'interface', id }, { level: 'interface', id: renew('interface', id) }] as const)].flatMap(([scope, copy]) => {
    const grants = store.place(scope) ? store.roleGrantsAt(scope) : sealed.grants.filter((grant) => grant.scope.level === scope.level && grant.scope.id === scope.id);
    return grants.length > 0 && store.place(copy) ? [{ path: [...old.path, scope], copy, grants }] : [];
  });
  const places = [base, ...inside];

  // Groups first: what they get counts for the people in them.
  const onWorkspace = store.roleGrantsAt(workspace);
  for (const { copy, grants } of places) {
    for (const { principal, role } of grants) {
      if (principal.type !== 'group') continue;
      const most = onWorkspace.filter((grant) => grant.principal.type === 'group' && grant.principal.id === principal.id).map((grant) => grant.role);
      give(principal, copy, isWithin(permissionsOf(reader, [role]), permissionsOf(reader, most)) && reader.role(role) && most.length > 0 ? role : 'none');
    }
  }
  const people = new Set([starter, ...onWorkspace.flatMap((grant) => usersBehind(reader, grant.principal))]);
  for (const { copy, grants } of places) {
    // Without a role on the workspace the copy is closed to them. It stays so if they get one.
    for (const { principal } of grants) if (principal.type === 'user' && !people.has(principal.id)) give(principal, copy, 'none');
  }
  for (const userId of people) {
    const person = reader.person(userId);
    const most = userId === starter && isOwner ? ['owner' as const] : rolesAt(reader, person, [workspace]);
    const principal = { type: 'user', id: userId } as const;
    for (const { path, copy, grants } of places) {
      if (userId === starter && isOwner && copy.level === 'base') { made.push({ id: newId('grant'), principal, scope: copy, role: 'owner' }); continue; }
      const own = grants.filter((grant) => names(person, grant));
      const last = path.at(-1);
      const here: Person = { ...person, roleGrants: [...person.roleGrants.filter((grant) => grant.scope.id !== last?.id), ...own] };
      const inCopy: Person = { ...person, roleGrants: [...person.roleGrants, ...made.filter((grant) => names(person, grant))] };
      const without = rolesAt(reader, inCopy, [workspace, base.copy, ...(copy === base.copy ? [] : [copy])]);
      // The same as they have anyway is written down where the old base does so, too.
      const same = own.some((grant) => grant.principal.type === 'user') && without.length === 1 ? without[0] ?? null : null;
      const role = roleInCopy(reader, rolesAt(reader, here, path), { most, without, named }) ?? same;
      if (role) give(principal, copy, role);
    }
  }
}
const names = (person: Person, { principal }: RoleGrant): boolean => (principal.type === 'user' ? principal.id === person.userId : person.groupIds.has(principal.id));
const rolesAt = (reader: Reader, person: Person, path: readonly Scope[]): readonly RoleRef[] => rightsOnPath(person, path, reader.role).roles;
function permissionsOf(reader: Reader, roles: readonly RoleRef[]): Set<ScopedPermission> { return new Set(roles.flatMap((role) => [...(reader.role(role)?.permissions ?? [])])); }

const isWithin = <T>(some: ReadonlySet<T>, all: ReadonlySet<T>): boolean => [...some].every((one) => all.has(one));

interface Limits { /** What nobody gets more than. */ most: readonly RoleRef[]; /** What they have in the copy if nothing is given. */ without: readonly RoleRef[]; /** Roles that rules name. */ named: ReadonlySet<string> }
/**
 * The role to give in the copy to somebody who has `roles` in the old base. null: none, what they have anyway is right. The same role if it can be, also where another
 * one permits the same, because rules can name it. Whoever would lose a role that a rule names, or get one, could see what the rule closes. They and
 * those with several roles that can't be compared get "No access".
 */
function roleInCopy(reader: Reader, roles: readonly RoleRef[], { most, without, named }: Limits): RoleRef | null {
  const [old, anyway] = [new Set(roles), new Set(without)];
  const changed = [...old, ...anyway].filter((role) => !(old.has(role) && anyway.has(role)));
  if (changed.length === 0) return null;
  const [here, highest] = [permissionsOf(reader, roles), permissionsOf(reader, most)];
  const [only, ...more] = old;
  if (only && more.length === 0 && reader.role(only) && isWithin(here, highest)) return only;
  return isWithin(permissionsOf(reader, without), here) && changed.every((role) => !named.has(role)) ? null : 'none';
}

/** Returns the roles that these rules name. */
function copyRules(store: AccessStore, { sealed, renew, inside }: Restored): Set<string> {
  const named = new Set<string>();
  const name = ({ type, ...principal }: RulePrincipal): void => { if (type === 'role' && 'id' in principal) named.add(principal.id); };
  for (const old of sealed.tables) {
    const tableId = renew('table', old);
    if (!store.place({ level: 'table', id: tableId })) continue;
    const isThere = store.place({ level: 'table', id: old }) !== null;
    for (const rule of isThere ? store.recordRulesOf(old) : sealed.recordRules.filter((one) => one.tableId === old)) {
      name(rule.principal);
      store.saveRecordRule({ ...rule, id: newId('rule'), tableId, records: inside(rule.records) });
    }
    const today = isThere ? store.fieldRulesOf(old) : [];
    for (const rule of [...today, ...sealed.fieldRules.filter(({ fieldId }) => !store.field(fieldId))]) {
      const fieldId = renew('field', rule.fieldId);
      if (store.field(fieldId)?.tableId !== tableId) continue;
      name(rule.principal);
      store.saveFieldRule({ ...rule, id: newId('rule'), fieldId });
    }
  }
  return named;
}
