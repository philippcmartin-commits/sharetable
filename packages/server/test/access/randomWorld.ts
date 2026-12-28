import { BUILT_IN_ROLE_PERMISSIONS, BUILT_IN_ROLE_RANK, FIELD_ACCESS, SCOPED_PERMISSIONS, SEPARATE_PERMISSIONS } from '@sharetable/shared';
import type { BuiltInRole, Door, FieldAccess, FilterGroup, Id, Scope, ScopedPermission, SeparatePermission } from '@sharetable/shared';
import type { RoleRef, RulePrincipal } from '../../src/data/access/rows.ts';
import { byRole, createWorld, everyone, is, listPage, principal, smallOffice } from './world.ts';
import type { Someone } from './world.ts';

/** Same numbers every time, so a failure can be repeated. */
export function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % sides;
  };
}

interface Facts {
  grants: { who: Someone; scope: Scope; role: RoleRef }[]; separate: { who: Someone; scope: Scope; permission: SeparatePermission }[];
  roles: Map<RoleRef, { rank: number; permissions: ScopedPermission[] }>;
  fieldRules: { who: RulePrincipal; fieldId: Id<'field'>; access: FieldAccess }[]; recordRules: { who: RulePrincipal; tableId: Id<'table'>; records: 'all' | 'none' | FilterGroup }[];
}

/**
 * The rules of decision 002 written down a second time, slowly and with other words: from the bottom up, one permission at a time.
 * `past`: places in which someone must manage access so that rules don't bind them. For a page: the base and the table, not the interface.
 */
export function naive(facts: Facts, me: Id<'user'>, groups: Id<'group'>[], path: Scope[], past: Scope[][] = [path]) {
  const mine = (who: Someone) => who === me || groups.includes(who as Id<'group'>);
  const rolesHere = (): RoleRef[] => {
    for (let depth = path.length - 1; depth >= 0; depth -= 1) {
      const shutOut = path.slice(0, depth + 1).some((scope) => facts.grants.some((grant) => grant.who === me && grant.scope.id === scope.id && grant.role === 'none'));
      const counting = facts.grants.filter((grant) => grant.scope.id === path[depth]!.id && (shutOut ? grant.who === me : mine(grant.who)));
      const top = [...counting].sort((a, b) => facts.roles.get(b.role)!.rank - facts.roles.get(a.role)!.rank)[0];
      if (top) return counting.filter((grant) => facts.roles.get(grant.role)!.rank === facts.roles.get(top.role)!.rank).map((grant) => grant.role);
    }
    return [];
  };
  const roles = rolesHere();
  const can = (permission: ScopedPermission): boolean => {
    if (!roles.some((role) => role !== 'none')) return false;
    if (roles.some((role) => facts.roles.get(role)!.permissions.includes(permission))) return true;
    return facts.separate.some((grant) => mine(grant.who) && grant.permission === permission && path.some((scope) => scope.id === grant.scope.id));
  };
  const isFree = (): boolean => past.every((one) => (one === path ? can('access.manage') : naive(facts, me, groups, one).can('access.manage')));
  const named = (who: RulePrincipal) => who.type === 'everyone' || (who.type === 'role' ? roles.includes(who.id) : mine(who.id));
  const field = (fieldId: Id<'field'>): FieldAccess | undefined => {
    if (!can('record.read')) return undefined;
    const rules = isFree() ? [] : facts.fieldRules.filter((rule) => rule.fieldId === fieldId && named(rule.who));
    if (rules.length > 0 && rules.every((rule) => rule.access === 'hidden')) return 'hidden';
    const writes = can('record.update') || can('record.create');
    return writes && (rules.length === 0 || rules.some((rule) => rule.access === 'editable')) ? 'editable' : 'readOnly';
  };
  const records = (tableId: Id<'table'>): Set<string> | 'all' => {
    if (!can('record.read')) return new Set();
    const rules = facts.recordRules.filter((rule) => rule.tableId === tableId && named(rule.who));
    if (isFree() || rules.length === 0 || rules.some((rule) => rule.records === 'all')) return 'all';
    return new Set(rules.filter((rule) => rule.records !== 'none').map((rule) => JSON.stringify(rule.records)));
  };
  return { can, field, records };
}

export function randomWorld(seed: number) {
  const roll = dice(seed);
  const pick = <T>(list: readonly T[]): T => list[roll(list.length)]!;
  const world = createWorld();
  const one = smallOffice(world);
  const otherTable = world.table(one.app);
  const otherBase = world.base(one.ws);
  const scopes: Scope[] = [one.ws, one.app, one.staff, otherTable, one.portal, otherBase];
  const path = (scope: Scope): Scope[] => world.store.place(scope)!.path as Scope[];
  const users = [world.user(), world.user(), world.user()];
  const members = [0, 1, 2, 3].map(() => users.filter(() => roll(2) === 0));
  const groups = members.map((list) => world.group(...list));
  const groupsOf = (id: Id<'user'>) => groups.filter((_, i) => members[i]!.includes(id));
  const facts: Facts = { grants: [], separate: [], roles: new Map(), fieldRules: [], recordRules: [] };
  for (const [name, permissions] of Object.entries(BUILT_IN_ROLE_PERMISSIONS)) facts.roles.set(name as BuiltInRole, { rank: BUILT_IN_ROLE_RANK[name as BuiltInRole], permissions: [...permissions] });
  for (const rank of [20, 50, 50, 90]) {
    const permissions = SCOPED_PERMISSIONS.filter(() => roll(2) === 0);
    facts.roles.set(world.role(rank, permissions), { rank, permissions });
  }
  const roles = [...facts.roles.keys(), 'none' as const, 'viewer' as const];
  const used = new Set<string>();
  const once = (key: string) => !used.has(key) && Boolean(used.add(key));
  for (let i = 0; i < 9; i += 1) {
    const grant = { who: pick<Someone>([...users, ...groups]), scope: pick(scopes), role: pick(roles) };
    if (once(`${grant.who} ${grant.scope.id}`)) { facts.grants.push(grant); world.grant(grant.who, grant.scope, grant.role); }
  }
  for (let i = 0; i < 3; i += 1) {
    const grant = { who: pick<Someone>([...users, ...groups]), scope: pick(scopes), permission: pick(SEPARATE_PERMISSIONS) };
    if (once(`${grant.who} ${grant.scope.id} ${grant.permission}`)) { facts.separate.push(grant); world.permit(grant.who, grant.scope, grant.permission); }
  }
  const whom = (): RulePrincipal => pick([everyone, byRole(pick(roles)), principal(pick(users)), principal(pick(groups))]);
  const fields = [one.name, one.salary, one.boss];
  for (let i = 0; i < 5; i += 1) {
    const rule = { who: whom(), fieldId: pick(fields), access: pick(FIELD_ACCESS) };
    if (once(`field ${JSON.stringify(rule.who)} ${rule.fieldId}`)) { facts.fieldRules.push(rule); world.fieldRule(rule.who, rule.fieldId, rule.access); }
  }
  for (let i = 0; i < 4; i += 1) {
    const rule = { who: whom(), tableId: one.staff.id, records: pick<'all' | 'none' | FilterGroup>(['all', 'none', is(one.name, 'a'), is(one.name, 'b'), is(one.name, 'c')]) };
    if (once(`record ${JSON.stringify(rule.who)}`)) { facts.recordRules.push(rule); world.recordRule(rule.who, one.staff, rule.records); }
  }
  const page = world.page(one.portal, listPage(one.staff.id, { fields: fields.map((fieldId) => ({ fieldId, editable: true })), allow: true }));
  /** The two ways to the staff table. */
  const doors: { door: Door; seen: (who: Id<'user'>, of: Id<'group'>[]) => ReturnType<typeof naive> }[] = [
    { door: { via: 'base' }, seen: (who, of) => naive(facts, who, of, path(one.staff)) },
    { door: { via: 'page', pageId: page, draft: false }, seen: (who, of) => naive(facts, who, of, path(one.portal), [path(one.app), path(one.staff)]) },
  ];
  return { world, one, scopes, path, doors, users, groups, groupsOf, facts, fields, roll };
}
