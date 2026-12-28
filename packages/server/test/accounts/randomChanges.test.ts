import { expect, it } from 'vitest';
import { AppError, FIELD_ACCESS, INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS, SEPARATE_PERMISSIONS } from '@sharetable/shared';
import type { Scope, TableAccess } from '@sharetable/shared';
import { removeGroup, removeUser, updateGroup } from '../../src/accounts/index.ts';
import type { UserActor } from '../../src/accounts/context.ts';
import type { RulePrincipal } from '../../src/data/access/rows.ts';
import { is, listPage, principal, signedIn, smallOffice } from '../access/world.ts';
import { together } from './together.ts';

/** Same numbers every time, so a failure can be repeated. */
function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % sides;
  };
}
const DOORS = 2;
const OFFICES = 30;
const CHANGES = 12;

/** One random office. Each call makes one random change by a random person and says what everyone could do before and after. */
function randomOffice(seed: number) {
  const roll = dice(seed);
  const pick = <T>(list: readonly T[]): T => list[roll(list.length)]!;
  const { world, accounts } = together();
  const { ws, app, staff, name, salary, boss, portal } = smallOffice(world);
  const scopes: Scope[] = [ws, app, staff, world.table(app), portal];
  const users = [0, 1, 2, 3].map(() => world.user(roll(6) ? 'active' : 'suspended'));
  const groups = [0, 1, 2].map(() => world.group(...users.filter(() => roll(3) === 0)));
  const some = () => SCOPED_PERMISSIONS.filter(() => roll(2) === 0);
  const custom = [world.role(pick([20, 50, 80]), some()), world.role(50, some())];
  const roles = ['none', 'viewer', 'editor', 'creator', 'owner', 'owner', ...custom] as const;
  const who = () => pick([...users, ...groups]);
  /** The same thing twice in one place is refused by the database. Then there is one less. */
  const tryTo = (work: () => unknown): void => { try { work(); } catch (error) { if (!/UNIQUE/.test(String(error))) throw error; } };
  for (let i = 0; i < 7; i += 1) tryTo(() => world.grant(who(), pick(scopes), pick(roles)));
  for (let i = 0; i < 3; i += 1) tryTo(() => world.permit(who(), pick(scopes), pick(SEPARATE_PERMISSIONS)));
  world.permit(users[0]!, null, 'users.manage');
  for (const permission of INSTALLATION_PERMISSIONS) if (roll(3) === 0) tryTo(() => world.permit(who(), null, permission));
  const colleagues = { match: 'all' as const, items: [{ fieldId: boss, operator: pick(['isAnyOf', 'isNoneOf'] as const), value: { actor: 'usersInMyGroups' as const } }] };
  const named = (): RulePrincipal => pick<RulePrincipal>([{ type: 'everyone' }, principal(pick(users)), principal(pick(groups)), principal(pick(groups)), { type: 'role', id: pick(roles) }]);
  const records = () => pick(['all', 'none', is(name, 'a'), is(name, 'b'), colleagues] as const);
  for (let i = 0; i < 2; i += 1) {
    tryTo(() => world.fieldRule(named(), salary, pick(FIELD_ACCESS)));
    tryTo(() => world.recordRule(named(), staff, records()));
  }
  const page = world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }, { fieldId: salary, editable: true }], allow: true }));
  const doors = [{ via: 'base' }, { via: 'page', pageId: page, draft: false }] as const;

  /** Suspended people are looked at as if they were active, because they can be restored. */
  const look = () => {
    const suspended = users.filter((user) => world.store.userStatus(user) === 'suspended');
    suspended.forEach((user) => world.setStatus(user, 'active'));
    const seen = users.map((user) => ({
      permissions: new Set([...scopes.flatMap((scope) => SCOPED_PERMISSIONS.filter((one) => world.can(user, one, scope)).map((one) => `${one} ${scope.id}`)), ...INSTALLATION_PERMISSIONS.filter((one) => world.can(user, one, null))]),
      tables: doors.map((door) => world.service.table(signedIn(user), door, staff.id)),
      colleagues: [...world.service.createGate(signedIn(user), doors[0], 'app').usersInMyGroups].sort().join(),
      groups: new Set(world.store.groupsOf(user)),
    }));
    suspended.forEach((user) => world.setStatus(user, 'suspended'));
    return seen;
  };
  let before = look();
  return (step: number) => {
    const me = pick([0, 0, 1]);
    const actor = signedIn(users[me]!) as UserActor;
    const caller = { actor, address: null };
    const [group, path] = [pick(groups), pick([ws, app, app])];
    const place = () => (path === ws ? pick(scopes) : pick(scopes.slice(1)));
    const { changes } = world;
    const operations = {
      updateGroup: () => updateGroup(accounts, caller, group, { userIds: users.filter(() => roll(2) === 0) }),
      removeGroup: () => removeGroup(accounts, caller, group),
      removeUser: () => removeUser(accounts, caller, pick(users)),
      grantRole: () => changes.grantRole(actor, path, { principal: principal(who()), scope: place(), role: pick(roles) }),
      revokeRole: () => { const grants = scopes.flatMap((scope) => world.store.roleGrantsAt(scope)); if (grants.length > 0) changes.revokeRole(actor, path, pick(grants).id); },
      grantSeparate: () => changes.grantSeparate(actor, path, { principal: principal(who()), scope: place(), permission: pick(SEPARATE_PERMISSIONS) }),
      updateRole: () => changes.updateRole(actor, pick(custom), { name: `x${step}`, rank: pick([10, 20, 50, 80, 90]), permissions: some() }),
      setRecordRule: () => changes.setRecordRule(actor, app.id, { principal: named(), tableId: staff.id, records: records() }),
      setFieldRule: () => changes.setFieldRule(actor, app.id, { principal: named(), fieldId: salary, access: pick(FIELD_ACCESS) }),
      grantInstallation: () => changes.grantInstallation(actor, { principal: principal(who()), permission: pick(INSTALLATION_PERMISSIONS) }),
    };
    const operation = pick(Object.keys(operations) as (keyof typeof operations)[]);
    try { operations[operation](); } catch (error) {
      if (error instanceof AppError) return null;
      throw error;
    }
    const removed = users.map((user) => world.store.userStatus(user) === 'removed');
    const result = { operation, before, after: look(), me, removed, scopes, app, staff };
    before = result.after;
    return result;
  };
}

/** What `a` shows that `b` does not. */
function wider(a: TableAccess, b: TableAccess): string | null {
  for (const [id, access] of a.fields) if (access !== 'hidden' && (b.fields.get(id) ?? 'hidden') === 'hidden') return 'field';
  if (b.recordFilters === null) return null;
  if (a.recordFilters === null) return 'all records';
  const known = new Set(b.recordFilters.map((filter) => JSON.stringify(filter)));
  return a.recordFilters.some((filter) => !known.has(JSON.stringify(filter))) ? 'records' : null;
}

it('random changes by random people give nobody more than the person making them has, and joining takes nothing they lack', () => {
  const done: Record<string, number> = {};
  let change = randomOffice(1);
  for (let n = 0; n < OFFICES * CHANGES; n += 1) {
    const [seed, step] = [Math.floor(n / CHANGES) + 1, n % CHANGES];
    if (step === 0) change = randomOffice(seed);
    const result = change(step);
    if (!result) continue;
    const { operation, before, after, me, removed, scopes, app, staff } = result;
    done[operation] = (done[operation] ?? 0) + 1;
    const label = `seed ${seed}, change ${step}, ${operation}`;
    const mine = before[me]!;
    const holds = (permission: string, id: string) => mine.permissions.has(`${permission} ${id}`);
    const [workspace] = scopes as [Scope];
    // Who manages access on the workspace gives and takes grants everywhere in it with the rights from there.
    const fromAbove = /^(grant|revoke)(Role|Separate)$/.test(operation) && holds('access.manage', workspace.id);
    const allowed = (one: string): boolean => mine.permissions.has(one) || (fromAbove && one.includes(' ') && holds(one.split(' ')[0]!, workspace.id));
    const manages = fromAbove || (holds('access.manage', app.id) && holds('access.manage', staff.id));
    after.forEach((now, i) => {
      if (removed[i]) return;
      const was = before[i]!;
      expect([...now.permissions].filter((one) => !was.permissions.has(one) && !allowed(one)), `${label}: gives`).toEqual([]);
      const onlyJoined = [...was.groups].every((id) => now.groups.has(id)) && now.groups.size > was.groups.size;
      if (onlyJoined || !/Group|User/.test(operation)) expect([...was.permissions].filter((one) => !now.permissions.has(one) && !allowed(one)), `${label}: takes`).toEqual([]);
      if (manages) return;
      for (let door = 0; door < DOORS; door += 1) {
        const [a, b] = [now.tables[door]!, was.tables[door]!];
        if (!a.permissions.has('record.read')) continue;
        const [read, asks] = [b.permissions.has('record.read'), JSON.stringify(a.recordFilters).includes('usersInMyGroups')];
        expect(wider(a, read ? b : mine.tables[door]!), `${label}: sight`).toBeNull();
        if (!read || !asks || now.colleagues === was.colleagues) continue;
        const grew = now.colleagues.length > was.colleagues.length;
        expect(JSON.stringify(a.recordFilters).includes(grew ? 'isAnyOf' : 'isNoneOf'), `${label}: colleagues`).toBe(false);
      }
    });
  }
  expect(Object.keys(done).length).toBeGreaterThanOrEqual(9);
});
