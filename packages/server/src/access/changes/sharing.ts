import { AppError } from '@sharetable/shared';
import type { Actor, CoveredTable, Id, PlanAnswer, SharedPerson, SharingAnswer, ViewingPlan } from '@sharetable/shared';
import type { RoleRef } from '../../data/access/rows.ts';
import { samePrincipal, usersBehind } from '../change.ts';
import { opensBase } from '../clients.ts';
import { coveredTables, toldTo } from '../covers.ts';
import { rightsAt } from '../decide.ts';
import { decidingGrants } from '../role.ts';
import { createReader } from '../reader.ts';
import { EVERYTHING } from '../sight.ts';
import { rulesAt, rulesOnPage } from '../table.ts';
import { accountOf, plannedWho } from '../who.ts';
import type { Who } from '../who.ts';
import { inChange, missing, needGrants, needManage } from './check.ts';
import type { ChangeParts, Changed, Check, PathScope } from './check.ts';
import { roleGrantChanges } from './roleGrants.ts';
import { needRecordRule, ruleEditing } from './rules.ts';

type Limits = ViewingPlan['limits'];
interface Place { baseId: Id<'base'>; interfaceId: Id<'interface'> }
/** What somebody gets, before they have it. `groupId` null with limits: a group that will be made for it. */
type Plan = Pick<ViewingPlan, 'role' | 'groupId' | 'limits'>;
const pathOf = ({ baseId }: Place): PathScope => ({ level: 'base', id: baseId });
const scopeOf = ({ interfaceId }: Place) => ({ level: 'interface', id: interfaceId }) as const;

/** Everything behind the window "Share" of an interface (decision 032). */
export function sharing(parts: ChangeParts) {
  const covered = ({ reader, store, who: asker }: Check, who: Who, place: Place, groupId: Id<'group'> | null): CoveredTable[] => toldTo(reader, asker, coveredTables(reader, who, place.interfaceId),
    (tableId) => groupId !== null && store.recordRulesOf(tableId).some(({ principal }) => principal.type === 'group' && principal.id === groupId));

  /** Checks a plan without changing anything. Limits need the right to make rules, everything else the right to give roles. */
  function needPlan(check: Check, place: Place, { role, groupId, limits }: Plan): Who {
    needGrants(check, pathOf(place), scopeOf(place));
    needManage(check, pathOf(place));
    if (!check.reader.role(role as RoleRef)?.permissions.has('record.read')) throw new AppError('invalidValue', 'With this role nobody can open the interface', { path: ['role'] });
    if (groupId && !check.store.groupExists(groupId)) throw missing();
    if (new Set(limits.map((limit) => limit.tableId)).size < limits.length) throw new AppError('invalidValue', 'A table can have only one limit', { path: ['client', 'limits'] });
    for (const limit of limits) needRecordRule(check, place.baseId, limit);
    const who = plannedWho(check.reader, { ...place, role, groupId, limits });
    if (!groupId) return who;
    if (opensBase(check.reader, who, place.baseId)) throw new AppError('conflict', 'This group can open the base itself, so it is not for clients. Choose another one, or make a new one', { path: ['client', 'group'] });
    const now = check.store.roleGrantsAt(scopeOf(place)).find((grant) => samePrincipal(grant.principal, { type: 'group', id: groupId }));
    if (now && now.role !== role) throw new AppError('conflict', 'This group has another role on this interface. Choose that one, or change it first', { path: ['role'] });
    if (limits.some(({ tableId }) => check.reader.rules(tableId).records.some(({ principal }) => principal.type === 'group' && principal.id === groupId))) {
      throw new AppError('conflict', 'The group has a limit of its own on one of these tables by now. Load this window again', { path: ['client', 'limits'] });
    }
    return who;
  }

  return {
    /** Who has the interface now, and through what. The caller adds what belongs to accounts. */
    sharingOf: (actor: Actor, place: Place): Omit<SharingAnswer, 'inviting' | 'byLink'> => inChange(parts, actor, (check) => {
      const { store, reader } = check;
      needGrants(check, pathOf(place), scopeOf(place));
      const grants = [...store.roleGrantsAt(scopeOf(place))];
      const path = reader.livePlace(scopeOf(place))?.path ?? [];
      const names = new Map(store.namedUsers().map(({ id, name }) => [id, name]));
      const ids = new Set(path.flatMap((scope) => store.roleGrantsAt(scope)).flatMap((grant) => usersBehind(reader, grant.principal)));
      const people = [...ids].flatMap((id): SharedPerson[] => {
        const name = names.get(id);
        if (name === undefined || rightsAt(reader, accountOf(reader, id), scopeOf(place))?.has('record.read') !== true) return [];
        const deciding = decidingGrants(reader.person(id), path, reader.role);
        return [{ id, name, roles: [...new Set(deciding.map((grant) => grant.role))], grants: deciding.map(({ id: grantId, scope, principal }) => ({
          id: grantId, level: scope.level as SharedPerson['grants'][number]['level'], groupId: principal.type === 'group' ? principal.id : null,
        })) }];
      });
      const knowsRules = rightsAt(reader, check.who, pathOf(place))?.has('access.manage') === true;
      const groupNames = new Map(store.namedGroups().map(({ id, name }) => [id, name]));
      const groups = grants.flatMap(({ principal, role }) => (principal.type !== 'group' || role === 'none' ? [] : [{
        id: principal.id, name: groupNames.get(principal.id) ?? '', members: reader.members(principal.id).length,
        tables: knowsRules ? covered(check, plannedWho(reader, { ...place, role, groupId: principal.id, limits: [] }), place, principal.id) : null,
      }]));
      const managers = new Set(store.separateGrantsAt(null).filter((grant) => grant.permission === 'users.manage').flatMap((grant) => usersBehind(reader, grant.principal)));
      return { people: people.sort((a, b) => a.name.localeCompare(b.name, 'en')), grants, groups, mayInvite: [...names].filter(([id]) => managers.has(id)).map(([, name]) => name) };
    }),
    /** What would be, by the same rules as afterwards. */
    planned: (actor: Actor, place: Place, plan: Plan): PlanAnswer => inChange(parts, actor, (check) => {
      const who = needPlan(check, place, plan);
      const members = plan.groupId ? check.reader.members(plan.groupId) : [];
      return { tables: covered(check, who, place, plan.groupId), members: members.length, limited: membersLimited(check, place.baseId, members, plan.limits).length };
    }),
    /**
     * Role and limits for a group, all or nothing. Afterwards it is looked at what is really open: a table that nobody said is open to these people stops it,
     * for example because a rule for everyone opens more than the new one closes.
     */
    shareWithGroup: (actor: Actor, place: Place, { role, groupId, limits }: Plan & { groupId: Id<'group'> }, open: readonly Id<'table'>[]): Changed => inChange(parts, actor, (check) => {
      needPlan(check, place, { role, groupId, limits });
      membersLimited(check, place.baseId, check.reader.members(groupId), limits);
      const principal = { type: 'group', id: groupId } as const;
      for (const { tableId, records } of limits) ruleEditing(parts).setRecordRule(actor, place.baseId, { principal, tableId, records });
      const changed = roleGrantChanges(parts).grantRole(actor, pathOf(place), { principal, scope: scopeOf(place), role: role as RoleRef });
      const after = createReader(check.store);
      const tables = coveredTables(after, plannedWho(after, { ...place, role, groupId, limits: [] }), place.interfaceId);
      if (tables.some(({ tableId, sees }) => sees === 'all' && !open.includes(tableId))) {
        throw new AppError('conflict', 'One of the tables on these pages would be open without any limit. Say for each table what these people may see', { path: ['open'] });
      }
      return changed;
    }),
    /** Somebody who has more in this base than the group would not be held by its limits, or would suddenly be held by them where they work. */
    needNothingElse: (actor: Actor, { baseId }: Place, userId: Id<'user'>, groupId: Id<'group'>): void => inChange(parts, actor, ({ reader, store }) => {
      const base = { level: 'base', id: baseId } as const;
      const inside = [base, ...store.tablesOf(baseId).map((id) => ({ level: 'table', id }) as const), ...store.interfacesOf(baseId).map((id) => ({ level: 'interface', id }) as const)];
      const { person } = accountOf(reader, userId);
      if (!person) throw missing();
      const [roleGrants, separateGrants] = [person.roleGrants.filter((one) => one.principal.id !== groupId), person.separateGrants.filter((one) => one.principal.id !== groupId)];
      const without: Who = { ...accountOf(reader, userId), person: { ...person, roleGrants, separateGrants } };
      if (inside.some((scope) => rightsAt(reader, without, scope)?.open)) {
        throw new AppError('conflict', 'This person already has something else in this base, so the limits of a client would not fit. Take that away first, or give them the role without limits', { path: ['to'] });
      }
    }),
    /** For looking at the page as somebody who isn't there yet. */
    needPreview: (actor: Actor, place: Place, plan: Plan): void => inChange(parts, actor, (check) => { needPlan(check, place, plan); }),
  };
}

/**
 * Who of a group that exists will see fewer records through the new limits: those whom no rule binds until now. Rules add up, so for somebody who is limited
 * already a new one would open more instead. Then nothing is done.
 */
function membersLimited({ reader, store }: Check, baseId: Id<'base'>, members: readonly Id<'user'>[], limits: Limits): Id<'user'>[] {
  const interfaces = store.interfacesOf(baseId).map((id) => ({ level: 'interface', id }) as const);
  return members.filter((userId) => {
    const who = accountOf(reader, userId);
    return limits.some(({ tableId }) => {
      const direct = rightsAt(reader, who, { level: 'table', id: tableId });
      const sights = [
        ...(direct?.has('record.read') ? [rulesAt(reader, who, direct, tableId)] : []),
        ...interfaces.flatMap((scope) => { const rights = rightsAt(reader, who, scope); return rights?.has('record.read') ? [rulesOnPage(reader, who, rights, tableId)] : []; }),
      ];
      if (sights.some((sight) => sight.filters !== null)) {
        throw new AppError('conflict', 'Somebody in this group is limited in one of these tables already, and would see more with another limit. Make a new group instead', { path: ['client', 'group'] });
      }
      return sights.some((sight) => sight !== EVERYTHING && sight.recordRuleIds.length === 0);
    });
  });
}
