import { describe, expect, it } from 'vitest';
import { SEPARATE_PERMISSIONS } from '@toastable/shared';
import type { FieldAccess, Id, RightsChange } from '@toastable/shared';
import { rightsAt } from '../../src/access/decide.ts';
import { accessNewsOf } from '../../src/access/news.ts';
import { outcomeOf } from '../../src/access/outcome.ts';
import { createReader } from '../../src/access/reader.ts';
import { tableAccess } from '../../src/access/table.ts';
import { whoIs } from '../../src/access/who.ts';
import type { RoleRef } from '../../src/data/access/rows.ts';
import { randomWorld } from './randomWorld.ts';
import { byRole, createWorld, is, principal, signedIn, smallOffice, viewAs } from './world.ts';

type UserId = Id<'user'>;
const OPEN: Record<FieldAccess, number> = { hidden: 0, readOnly: 1, editable: 2 };

// In parts, because together they take longer on a busy computer than one test may.
it.each([5000, 5030, 5060, 5090, 5120])('nobody who can do or see less afterwards is missed, over random grants and rules from %i', (first) => {
  const seen = { losing: 0, gaining: 0, neither: 0 };
  for (let seed = first; seed < first + 30; seed += 1) {
    const { world, one, scopes, doors, users, groups, facts, fields, roll } = randomWorld(seed);
    const [who, scope] = [roll(2) ? users[roll(3)]! : groups[roll(4)]!, scopes[roll(scopes.length)]!];
    const [roles, permission] = [[null, ...facts.roles.keys()], SEPARATE_PERMISSIONS[roll(SEPARATE_PERMISSIONS.length)]!];
    const role = roles[roll(roles.length)] ?? null;
    const isGrant = roll(3) > 0;
    const change = isGrant ? { kind: 'grant', scope, userOrGroup: who, to: role } as const : { kind: 'separate', scope, userOrGroup: who, permission, given: roll(2) === 0 } as const;
    const look = (id: UserId) => {
      const reader = createReader(world.store);
      const me = whoIs(reader, signedIn(id));
      return {
        may: scopes.flatMap((place) => [...rightsAt(reader, me, place)?.all() ?? []].map((permission) => `${place.id} ${permission}`)),
        sees: doors.map(({ door }) => tableAccess(reader, me, door, one.staff.id)),
      };
    };
    const before = users.map(look);
    const { losing, gaining } = outcomeOf(createReader(world.store), change);
    const at = [principal(who).type, who, scope.level, scope.id] as const;
    if (isGrant) world.run('DELETE FROM role_grants WHERE principal_type = ? AND principal_id = ? AND scope_level = ? AND scope_id = ?', ...at);
    else world.run('DELETE FROM separate_grants WHERE principal_type = ? AND principal_id = ? AND scope_level = ? AND scope_id = ? AND permission = ?', ...at, permission);
    if (change.kind === 'grant' ? change.to !== null : change.given) { if (isGrant) world.grant(who, scope, role as RoleRef); else world.permit(who, scope, permission); }
    users.forEach((id, i) => {
      const [was, now] = [before[i]!, look(id)];
      const lessSeen = (a: typeof was, b: typeof was): boolean => a.sees.some((table, k) => {
        const other = b.sees[k]!;
        if (fields.some((field) => OPEN[table.fields.get(field) ?? 'hidden'] > OPEN[other.fields.get(field) ?? 'hidden'])) return true;
        if (!other.recordFilters) return false;
        const left = new Set(other.recordFilters.map((filter) => JSON.stringify(filter)));
        return !table.recordFilters || table.recordFilters.some((filter) => !left.has(JSON.stringify(filter)));
      });
      const [less, more] = [was.may.some((one) => !now.may.includes(one)), now.may.some((one) => !was.may.includes(one))];
      if (less || lessSeen(was, now)) expect(losing, `seed ${seed}`).toContain(id);
      if (more || lessSeen(now, was)) expect(gaining, `seed ${seed}`).toContain(id);
      seen[losing.includes(id) ? 'losing' : gaining.includes(id) ? 'gaining' : 'neither'] += 1;
    });
  }
  // Otherwise the test says nothing. The seeds are fixed, so all parts together always have more than 20 of each.
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
});

describe('whose session ends', () => {
  const setUp = () => {
    const world = createWorld();
    const office = smallOffice(world);
    const [owner, person] = [world.user(), world.user()];
    world.grant(owner, office.ws, 'owner');
    const give = (role: string, to: UserId | Id<'group'> = person, scope: typeof office.app | typeof office.ws | typeof office.staff = office.app) =>
      world.changes.grantRole(signedIn(owner), scope.level === 'workspace' ? scope : office.app, { principal: principal(to), scope, role: role as 'viewer' });
    const outcome = (change: Extract<RightsChange, { kind: 'grant' | 'separate' | 'role' }>) => outcomeOf(createReader(world.store), change);
    return { world, ...office, owner, person, give, outcome };
  };
  it('only that of people who get less', () => {
    const { world, ws, app, staff, owner, person, give } = setUp();
    expect(give('viewer').losing).toEqual([]);
    expect(give('editor').losing).toEqual([]);
    expect(give('viewer').losing).toEqual([person]);
    // More on the workspace changes nothing in a base with a role of its own, and a role below takes away what came from above.
    expect(give('editor', person, ws).losing).toEqual([]);
    expect(give('none', person, staff).losing).toEqual([person]);
    const { id, losing } = world.changes.grantSeparate(signedIn(owner), app, { principal: principal(person), scope: app, permission: 'export' });
    expect(losing).toEqual([]);
    expect(world.changes.revokeSeparate(signedIn(owner), app, id).losing).toEqual([person]);
  });
  it('taking away "No access" is more, and so is a role that a better one of a group replaces', () => {
    const { world, app, owner, person, give } = setUp();
    give('editor', world.group(person));
    const { id, losing } = give('none');
    expect(losing).toEqual([person]);
    expect(world.changes.revokeRole(signedIn(owner), app, id).losing).toEqual([]);
    const lower = give('viewer');
    expect(lower.losing).toEqual([]);
    expect(world.changes.revokeRole(signedIn(owner), app, lower.id).losing).toEqual([]);
  });
  it('a role with more rights and a rule that hides something is less', () => {
    const { world, staff, name, salary, person, give } = setUp();
    world.fieldRule(byRole('editor'), salary, 'hidden');
    give('viewer');
    expect(give('editor').losing).toEqual([person]);
    give('viewer');
    world.recordRule(byRole('commenter'), staff, is(name, 'Garden'));
    expect(give('commenter').losing).toEqual([person]);
  });
  it('a custom role that loses a permission, and the permissions of the installation in both directions', () => {
    const { world, owner, person, give } = setUp();
    world.permit(owner, null, 'users.manage');
    const input = { name: 'Reader', rank: 15, permissions: ['record.read' as const] };
    const { id } = world.changes.createRole(signedIn(owner), input);
    give(id);
    expect(world.changes.updateRole(signedIn(owner), id, { ...input, permissions: ['record.read', 'export'] }).losing).toEqual([]);
    expect(world.changes.updateRole(signedIn(owner), id, input).losing).toEqual([person]);
    const given = world.changes.grantInstallation(signedIn(owner), { principal: principal(person), permission: 'users.manage' });
    expect([given.losing, world.changes.revokeInstallation(signedIn(owner), given.id).losing]).toEqual([[person], [person]]);
  });
});

describe('the news of access', () => {
  const setUp = () => {
    const world = createWorld();
    const office = smallOffice(world);
    const [owner, person] = [world.user(), world.user()];
    world.grant(owner, office.ws, 'owner');
    const give = (scope: typeof office.app | typeof office.portal | typeof office.staff | typeof office.ws, role = 'viewer', to: UserId | Id<'group'> = person, by = owner) =>
      world.changes.grantRole(signedIn(by), scope.level === 'workspace' ? scope : office.app, { principal: principal(to), scope, role: role as 'viewer' }).id;
    const news = (id: UserId = person) => accessNewsOf(world.store, signedIn(id));
    return { world, ...office, owner, person, give, news };
  };
  it('says who gave what where, and is new again after each gain', () => {
    const { world, ws, app, staff, owner, person, give, news } = setUp();
    give(app);
    const by = { id: owner, name: owner };
    expect(news()).toMatchObject([{ by, unread: true, role: { id: 'viewer', builtIn: true }, permission: null, scope: app, name: app.id, baseId: app.id, baseName: null }]);
    const [first] = news();
    give(app);
    expect(news()).toEqual([first]);
    give(app, 'editor');
    expect(news()).toMatchObject([{ role: { id: 'editor' } }]);
    expect(news()[0]?.id).not.toBe(first?.id);
    give(staff, 'creator'); give(ws, 'editor');
    expect(news().map(({ scope, baseId, baseName }) => [scope, baseId, baseName])).toEqual(expect.arrayContaining([[staff, app.id, app.id], [ws, null, null]]));
    world.changes.grantSeparate(signedIn(owner), app, { principal: principal(person), scope: app, permission: 'export' });
    expect(news().find(({ permission }) => permission === 'export')).toMatchObject({ role: null, scope: app });
    expect(news(owner)).toEqual([]);
  });
  it('is not there for less, and gone with the role, the place and the group', () => {
    const { world, app, person, owner, give, news } = setUp();
    const group = world.group(person);
    const id = give(app, 'editor', group);
    expect(news()).toHaveLength(1);
    world.leave(group, person);
    expect(news()).toEqual([]);
    world.join(group, person);
    give(app, 'none');
    expect(news()).toEqual([]);
    world.changes.revokeRole(signedIn(owner), app, world.store.roleGrantsOf(person, [])[0]!.id);
    expect(news()).toHaveLength(1);
    give(app, 'viewer', group);
    expect(news()).toEqual([]);
    give(app, 'editor', group);
    world.trash('base', app.id);
    expect(news()).toEqual([]);
    world.run('UPDATE bases SET deleted_at = NULL');
    world.changes.revokeRole(signedIn(owner), app, id);
    expect(news()).toEqual([]);
  });
  it('tells nobody but the person: not with an interface only who gave it, not what others get, and nothing while viewing as them', () => {
    const { world, app, portal, person, give, news } = setUp();
    give(portal);
    expect(news()).toMatchObject([{ by: null, scope: portal, name: portal.id, baseName: null }]);
    const other = world.user();
    give(app, 'viewer', other);
    expect(news()).toHaveLength(1);
    give(app, 'owner');
    expect(news()).toHaveLength(2);
    expect(accessNewsOf(world.store, viewAs(person, other, app.id))).toEqual([]);
    expect(accessNewsOf(world.store, world.token(person, [app.id], true))).toEqual([]);
  });
  it('whoever gives themselves something isn\'t told', () => {
    const { ws, owner, give, news, app } = setUp();
    give(app, 'viewer', owner); give(app, 'owner', owner); give(ws, 'owner', owner);
    expect(news(owner)).toEqual([]);
  });
});
