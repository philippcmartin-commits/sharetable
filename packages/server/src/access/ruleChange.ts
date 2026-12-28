import { asksForUser, isActorOperand, leavesOf } from '@sharetable/shared';
import type { FilterGroup, Id, RightsChange, Scope } from '@sharetable/shared';
import type { RoleRef } from '../data/access/rows.ts';
import type { Affected, Side } from './change.ts';
import type { Reader } from './reader.ts';
import { rightsOnPath } from './role.ts';
import type { Person } from './role.ts';
import { EVERYTHING, fieldAccessIn, openness, readFilter, sightOf } from './sight.ts';
import type { Sight, TableRules } from './sight.ts';

type Path = readonly Scope[];
/** A table with rules in a base where the actor doesn't manage access, and the ways to it: directly and through each interface. `managed`: who manages access in all of these places is not bound by the rules. */
interface Door { path: Path; managed: readonly Path[] }
interface Watched { base: Scope; rules: TableRules; doors: readonly Door[] }

export function watchedTables(reader: Reader, manages: (scope: Scope) => boolean): Watched[] {
  return reader.store.tablesWithRules().flatMap((id) => {
    const table: Scope = { level: 'table', id };
    const place = reader.place(table);
    if (!place?.baseId) return [];
    const base: Scope = { level: 'base', id: place.baseId };
    if (manages(base) && manages(table)) return [];
    const toBase = place.path.slice(0, 2);
    const interfaces = reader.store.interfacesOf(place.baseId).map((one): Door => ({ path: [...toBase, { level: 'interface', id: one }], managed: [toBase, place.path] }));
    return [{ base, rules: reader.rules(id), doors: [{ path: place.path, managed: [place.path] }, ...interfaces] }];
  });
}
interface AtPlace { reads: boolean; manages: boolean; roles: readonly RoleRef[] }
/** A `Side` never changes, and every table of a base has the same interfaces, so this is worked out once per place. */
const kept = new WeakMap<Side, Map<string, AtPlace>>();
function atPlace(side: Side, path: Path): AtPlace {
  const known = kept.get(side) ?? new Map<string, AtPlace>();
  kept.set(side, known);
  const key = path.at(-1)?.id ?? '';
  let found = known.get(key);
  if (!found) {
    const { granted, roles } = rightsOnPath(side.person, path, side.roles);
    found = { reads: granted.has('record.read'), manages: granted.has('access.manage'), roles };
    known.set(key, found);
  }
  return found;
}

const isUnbound = (side: Side, { managed }: Door): boolean => managed.every((path) => atPlace(side, path).manages);

/** What the rules leave someone behind one door. null: the door is closed for them. */
function look(side: Side | null, door: Door, rules: TableRules): Sight | null {
  if (!side) return null;
  const { reads, roles } = atPlace(side, door.path);
  if (!reads) return null;
  return isUnbound(side, door) ? EVERYTHING : sightOf({ userId: side.person.userId, groupIds: side.person.groupIds, roles }, rules);
}

/** Same groups and same roles: then the same rules apply as before, and there is nothing to compare. */
function sameEyes(before: Side | null, after: Side | null, door: Door): boolean {
  if (!before || !after || before.person.groupIds !== after.person.groupIds) return false;
  const [a, b] = [atPlace(before, door.path), atPlace(after, door.path)];
  return a.reads === b.reads && isUnbound(before, door) === isUnbound(after, door) && a.roles.length === b.roles.length && a.roles.every((role) => b.roles.includes(role));
}

/** Does `a` show anything `b` might not? Filters are compared by rule; two different ones always count as wider. */
function wider(a: Sight, b: Sight, otherPerson: boolean): boolean {
  const fields = new Set([...a.fields.keys(), ...b.fields.keys()]);
  if ([...fields].some((id) => openness(fieldAccessIn(a, id)) > openness(fieldAccessIn(b, id)))) return true;
  if (b.filters === null) return false;
  if (a.filters === null) return true;
  const known = new Set(b.filters.map((one) => one.ruleId));
  // "Owner is the current user" is the same rule for two people and still shows them different records.
  return a.filters.some((one) => !known.has(one.ruleId) || (otherPerson && asksForUser(one.filter)));
}

/** Bases in which the change alters what rules do for someone, although the actor doesn't manage access there. */
export function basesWithRuleChange(watched: readonly Watched[], pair: Affected, change: RightsChange, actor: Person | null, roles: Side['roles']): Scope[] {
  // Leaving groups is free unless it shows more.
  const onlyLeaves = change.kind === 'membership' && change.groupIds.every((id) => pair.before?.person.groupIds.has(id));
  const asPerson = change.kind === 'account';
  const own: Side | null = actor ? { person: actor, roles } : null;
  return watched.filter(({ rules, doors }) => doors.some((door) => {
    if (sameEyes(pair.before, pair.after, door)) return false;
    const after = look(pair.after, door, rules);
    if (!after) return false;
    const before = look(pair.before, door, rules);
    if (before) {
      if (wider(after, before, false)) return true;
      return !onlyLeaves && before !== EVERYTHING && [...after.ownRuleIds].some((id) => !before.ownRuleIds.has(id));
    }
    const mine = look(own, door, rules);
    return after.ownRuleIds.size > 0 || !mine || wider(after, mine, asPerson);
  })).map(({ base }) => base);
}

/** Whether somebody sees something in one of these tables as `one` that they might not as `other`. */
export const showsMore = (watched: readonly Watched[], one: Side | null, other: Side | null): boolean => watched.some(({ rules, doors }) => doors.some((door) => {
  if (sameEyes(one, other, door)) return false;
  const [a, b] = [look(one, door, rules), look(other, door, rules)];
  return a !== null && (b === null || wider(a, b, false));
}));

/** With these a shorter list of colleagues can match more records. */
const WIDER_WITH_FEWER: ReadonlySet<string> = new Set(['isNot', 'isNoneOf', 'hasNoneOf', 'hasAllOf', 'isExactly']);
const namesColleagues = (filter: FilterGroup, joins: boolean): boolean => leavesOf(filter).some(({ operator, value }) =>
  isActorOperand(value) && (value as { actor: string }).actor === 'usersInMyGroups' && (joins || WIDER_WITH_FEWER.has(operator)));

interface Colleague { userId: Id<'user'>; base: Scope }

/**
 * Rules can say "someone in my groups". Then a new member changes what the others see, and the other way round,
 * without any rule being touched: adding a manager to one's own group would open the manager's records.
 * Gives a function for all changes of one operation. What it finds out about a group counts for every member who joins or leaves it.
 */
export function colleaguesAffected(reader: Reader, watched: readonly Watched[]): (change: RightsChange, after: Side | null) => Colleague[] {
  const asking = watched.filter(({ rules }) => rules.records.some((rule) => {
    const filter = readFilter(rule.records);
    return filter !== null && namesColleagues(filter, true);
  }));
  if (asking.length === 0) return () => [];
  const basesFor = (side: Side, joins: boolean): Scope[] =>
    asking.filter(({ rules, doors }) => doors.some((door) => look(side, door, rules)?.filters?.some((one) => namesColleagues(one.filter, joins)))).map(({ base }) => base);
  const known = new Map<string, Colleague[]>();
  const members = (group: Id<'group'>, joins: boolean): Colleague[] => {
    const key = `${group} ${joins}`;
    const found = known.get(key)
      ?? reader.members(group).flatMap((userId) => basesFor({ person: reader.person(userId), roles: reader.role }, joins).map((base) => ({ userId, base })));
    known.set(key, found);
    return found;
  };
  return (change, after) => {
    const next = change.kind === 'membership' ? change.groupIds : change.kind === 'account' && change.action === 'remove' ? [] : null;
    if (!next) return [];
    const { userId } = change as Extract<RightsChange, { userId: unknown }>;
    const now = reader.person(userId).groupIds;
    const joined = next.filter((id) => !now.has(id));
    const left = [...now].filter((id) => !next.includes(id));
    return ([[joined, true], [left, false]] as const).flatMap(([groups, joins]) => (groups.length === 0 ? [] : [
      ...groups.flatMap((id) => members(id, joins)).filter((one) => one.userId !== userId),
      ...(after ? basesFor(after, joins).map((base) => ({ userId, base })) : []),
    ]));
  };
}
