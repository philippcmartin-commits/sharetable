import { describe, expect, it } from 'vitest';
import { SCOPED_PERMISSIONS, SEPARATE_PERMISSIONS } from '@sharetable/shared';
import type { FieldAccess, Id, Scope, ScopedPermission, TableAccess } from '@sharetable/shared';
import { naive, randomWorld } from './randomWorld.ts';
import { principal, signedIn } from './world.ts';

type Rows = Set<string> | 'all';
const rowsOf = ({ recordFilters }: TableAccess): Rows => (recordFilters ? new Set(recordFilters.map((filter) => JSON.stringify(filter))) : 'all');
const isOpen = (access: FieldAccess | undefined): boolean => access !== undefined && access !== 'hidden';
const within = (rows: Rows, limit: Rows): boolean => limit === 'all' || (rows !== 'all' && [...rows].every((filter) => limit.has(filter)));

describe('random grants and rules', () => {
  it('lead to the same result as a second, simple implementation', () => {
    let allowed = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const { world, one, scopes, path, doors, users, groupsOf, facts, fields } = randomWorld(seed);
      for (const user of users) {
        for (const scope of scopes) {
          const expected = naive(facts, user, groupsOf(user), path(scope));
          const wanted = SCOPED_PERMISSIONS.filter(expected.can);
          allowed += wanted.length;
          expect(SCOPED_PERMISSIONS.filter((permission) => world.can(user, permission, scope)), `seed ${seed}, ${scope.level}`).toEqual(wanted);
        }
        for (const { door, seen } of doors) {
          const expected = seen(user, groupsOf(user));
          const table = world.service.table(signedIn(user), door, one.staff.id);
          const hint = `seed ${seed}, ${door.via}`;
          for (const id of fields) expect(table.fields.get(id), hint).toBe(expected.field(id));
          expect(rowsOf(table), hint).toEqual(expected.records(one.staff.id));
        }
      }
    }
    expect(allowed).toBeGreaterThan(500);
  });

  it('exceeds finds every permission a change of groups gives or joining takes, and no opened field or record gets past it', () => {
    const seen = { refused: 0, free: 0 };
    for (let seed = 1000; seed < 1090; seed += 1) {
      const { world, one, scopes, path, doors, users, groups, groupsOf, facts, fields, roll } = randomWorld(seed);
      const [actor, person] = users as [Id<'user'>, Id<'user'>];
      const next = groups.filter(() => roll(2) === 0);
      const found = world.service.exceeds(signedIn(actor), { kind: 'membership', userId: person, groupIds: next });
      const sides = (scope: Scope) => [naive(facts, person, groupsOf(person), path(scope)), naive(facts, person, next, path(scope)), naive(facts, actor, groupsOf(actor), path(scope)), naive(facts, person, groupsOf(person).filter((id) => next.includes(id)), path(scope))] as const;
      const more = scopes.flatMap((scope) => {
        const [before, after, own, stayed] = sides(scope);
        return SCOPED_PERMISSIONS.filter((permission) => !own.can(permission) && (after.can(permission) ? !before.can(permission) : stayed.can(permission)));
      });
      expect(new Set(found.filter((one) => one.what !== 'rule').map((one) => one.what)), `seed ${seed}`).toEqual(new Set(more));
      seen[found.length > 0 ? 'refused' : 'free'] += 1;
      if (found.length > 0) continue;
      // Someone who manages access in this base and on this table may open whatever they like there.
      const manages = [one.app, one.staff].every((scope) => naive(facts, actor, groupsOf(actor), path(scope)).can('access.manage'));
      if (manages) continue;
      for (const { door, seen: through } of doors) {
        const [before, after, own] = [through(person, groupsOf(person)), through(person, next), through(actor, groupsOf(actor))];
        const hint = `seed ${seed}, ${door.via}`;
        for (const id of fields) if (isOpen(after.field(id))) expect(isOpen(before.field(id)) || isOpen(own.field(id)), hint).toBe(true);
        const [was, now, actors] = [before, after, own].map((side) => side.records(one.staff.id)) as [Rows, Rows, Rows];
        expect(within(now, was) || within(now, actors), hint).toBe(true);
      }
    }
    expect(seen.refused).toBeGreaterThan(10);
    expect(seen.free).toBeGreaterThan(10);
  });

  it('no role and no separate permission that someone manages to give or take goes beyond their own rights, in the base or through a page', () => {
    const seen = { done: 0, refused: 0, limited: 0 };
    for (let seed = 2000; seed < 2190; seed += 1) {
      const { world, one, scopes, doors, users, groups, facts, fields, roll } = randomWorld(seed);
      const pick = <T>(list: readonly T[]): T => list[roll(list.length)]!;
      const [actor, ...others] = users as [Id<'user'>, ...Id<'user'>[]];
      const me = signedIn(actor);
      // Often an Owner of the base, who may still be limited on the table or the interface.
      if (roll(3) > 0) try { world.grant(actor, one.app, 'owner'); } catch { /* Has a role there. */ }
      world.grant(world.user(), one.ws, 'owner');
      const look = (who: Id<'user'>) => ({
        can: new Set(scopes.flatMap((scope) => SCOPED_PERMISSIONS.filter((permission) => world.can(who, permission, scope)).map((permission) => `${permission} ${scope.id}`))),
        through: doors.map(({ door }) => world.service.table(signedIn(who), door, one.staff.id)),
      });
      const [own, before] = [look(actor), others.map(look)];
      const holds = (permission: ScopedPermission, id: string): boolean => own.can.has(`${permission} ${id}`) || (own.can.has(`access.manage ${one.ws.id}`) && own.can.has(`${permission} ${one.ws.id}`));
      const [scope, who, path] = [pick(scopes), principal(pick([...users, ...groups])), holds('access.manage', one.ws.id) ? one.ws : one.app];
      const [role] = world.store.roleGrantsAt(scope);
      try {
        const kind = roll(4);
        if (kind === 0 && role) world.changes.revokeRole(me, path, role.id);
        else if (kind === 1) world.changes.grantSeparate(me, path, { principal: who, scope, permission: pick(SEPARATE_PERMISSIONS) });
        else world.changes.grantRole(me, path, { principal: who, scope, role: pick([...facts.roles.keys()]) });
      } catch (error) {
        if ((error as { code?: string }).code === undefined) throw error;
        seen.refused += 1;
        continue;
      }
      seen.done += 1;
      const manages = holds('access.manage', one.ws.id) || (holds('access.manage', one.app.id) && holds('access.manage', one.staff.id));
      if (!manages) seen.limited += 1;
      for (const [index, now] of others.map(look).entries()) {
        const was = before[index]!;
        const differs = [...now.can, ...was.can].filter((one) => now.can.has(one) !== was.can.has(one));
        expect(differs.filter((one) => { const [permission, id] = one.split(' ') as [ScopedPermission, string]; return !holds(permission, id); }), `seed ${seed}`).toEqual([]);
        if (manages) continue;
        for (const [door, table] of now.through.entries()) {
          const [old, mine] = [was.through[door]!, own.through[door]!];
          for (const id of fields) if (isOpen(table.fields.get(id))) expect(isOpen(old.fields.get(id)) || isOpen(mine.fields.get(id)), `seed ${seed}`).toBe(true);
          expect(within(rowsOf(table), rowsOf(old)) || within(rowsOf(table), rowsOf(mine)), `seed ${seed}`).toBe(true);
        }
      }
    }
    expect(seen.done).toBeGreaterThan(20);
    expect(seen.refused).toBeGreaterThan(20);
    expect(seen.limited).toBeGreaterThan(3);
  }, 120_000);
});
