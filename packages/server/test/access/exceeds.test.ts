import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor, Id, RightsChange } from '@sharetable/shared';
import { byRole, createWorld, everyone, is, signedIn, smallOffice, VIEWER } from './world.ts';

/** A manager of users who is Editor in the base, and a base they know nothing about. */
function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const elsewhere = world.workspace();
  const [manager, target] = [world.user(), world.user()];
  world.permit(manager, null, 'users.manage');
  world.grant(manager, office.app, 'editor');
  const whats = (change: RightsChange, actor: Actor = signedIn(manager)) => [...new Set(world.service.exceeds(actor, change).map((one) => one.what))].sort();
  const puts = (groupIds: Id<'group'>[], userId = target) => whats({ kind: 'membership', userId, groupIds });
  return { world, ...office, elsewhere, manager, target, whats, puts };
}

describe('adding to groups and taking out of them', () => {
  it('is free when the group has nothing the actor lacks', () => {
    const { world, app, puts } = setUp();
    const group = world.group();
    expect(puts([group])).toEqual([]);
    world.grant(group, app, 'viewer');
    expect(puts([group])).toEqual([]);
  });
  it('is refused for a group with a role the actor lacks, there or in an unknown workspace', () => {
    const { world, app, elsewhere, target, manager, puts } = setUp();
    const [creators, strangers] = [world.group(), world.group()];
    world.grant(creators, app, 'creator');
    world.grant(strangers, elsewhere, 'viewer');
    expect(puts([creators])).toEqual(['base.manage', 'interface.edit', 'schema.manage', 'view.manage']);
    expect(puts([strangers])).toEqual(['record.read', 'view.personal']);
    expect(puts([creators], manager)).toContain('schema.manage');
    expect(world.service.exceeds(signedIn(manager), { kind: 'membership', userId: target, groupIds: [strangers] })[0]).toMatchObject({ userId: target, scope: elsewhere });
  });
  it('is refused for a group that manages settings', () => {
    const { world, puts } = setUp();
    const group = world.group();
    world.permit(group, null, 'settings.manage');
    expect(puts([group])).toEqual(['settings.manage']);
  });
  it('wakes up a separate permission that had no role yet', () => {
    const { world, app, target, puts } = setUp();
    world.permit(target, app, 'export');
    const group = world.group();
    world.grant(group, app, 'viewer');
    expect(puts([group])).toEqual(['export']);
  });
  it('joining a group whose rule opens hidden salaries is refused, also for oneself', () => {
    const { world, app, target, manager, salary, puts } = setUp();
    world.grant(target, app, 'viewer');
    world.fieldRule(everyone, salary, 'hidden');
    const payroll = world.group();
    world.fieldRule(payroll, salary, 'readOnly');
    expect(puts([payroll])).toEqual(['rule']);
    expect(puts([payroll], manager)).toEqual(['rule']);
  });
  it('the same rule is no obstacle for someone who manages access in that base', () => {
    const { world, app, target, salary, whats } = setUp();
    world.grant(target, app, 'viewer');
    const payroll = world.group();
    world.fieldRule(payroll, salary, 'readOnly');
    const owner = world.user();
    world.grant(owner, app, 'owner');
    expect(whats({ kind: 'membership', userId: target, groupIds: [payroll] }, signedIn(owner))).toEqual([]);
  });
  it('leaving a group whose rule limits is refused, leaving one whose rule opens is free', () => {
    const { world, app, staff, name, target, salary, puts } = setUp();
    world.grant(target, app, 'viewer');
    const limited = world.group(target);
    world.recordRule(limited, staff, is(name, 'mine'));
    expect(puts([])).toEqual(['rule']);
    world.run('DELETE FROM record_rules');
    world.fieldRule(everyone, salary, 'hidden');
    world.fieldRule(limited, salary, 'readOnly');
    expect(puts([])).toEqual([]);
  });
  it('leaving a group is free, whatever role it gives', () => {
    const { world, ws, elsewhere, salary, target, puts } = setUp();
    const owners = world.group(target);
    world.grant(owners, ws, 'owner');
    world.grant(owners, elsewhere, 'owner');
    world.grant(target, ws, 'viewer');
    world.fieldRule(byRole('viewer'), salary, 'hidden');
    expect(puts([])).toEqual([]);
  });
  it('leaving is also free when a stricter rule applies afterwards', () => {
    const { world, app, salary, target, puts } = setUp();
    world.grant(target, app, 'viewer');
    world.grant(world.group(target), app, 'editor');
    world.fieldRule(byRole('viewer'), salary, 'hidden');
    expect(puts([])).toEqual([]);
  });
  it('joining is refused for any rule that then treats the person differently, also one that limits', () => {
    const { world, app, salary, target, puts } = setUp();
    const limited = world.group();
    world.fieldRule(limited, salary, 'hidden');
    expect(puts([limited])).toEqual([]);
    const viewers = world.group();
    world.grant(viewers, app, 'viewer');
    expect(puts([viewers])).toEqual([]);
    expect(puts([limited, viewers])).toEqual(['rule']);
    world.grant(target, app, 'viewer');
    expect(puts([limited])).toEqual(['rule']);
  });
  it('leaving a group whose lower role held someone back is refused', () => {
    const { world, elsewhere, target, puts } = setUp();
    const app = world.base(elsewhere);
    world.grant(target, elsewhere, 'editor');
    world.grant(world.group(target), app, 'none');
    expect(puts([])).toContain('record.update');
  });
  it('joining a group that says "someone in my groups" opens records of colleagues', () => {
    const { world, app, staff, boss, target, manager, puts } = setUp();
    world.grant(target, app, 'viewer');
    world.recordRule(everyone, staff, { match: 'all', items: [{ fieldId: boss, operator: 'isAnyOf', value: { actor: 'usersInMyGroups' } }] });
    const team = world.group(manager);
    expect(world.service.exceeds(signedIn(manager), { kind: 'membership', userId: target, groupIds: [team] }).map((one) => one.userId).sort()).toEqual([manager, target].sort());
    world.join(team, target);
    expect(puts([])).toEqual([]);
  });
  it('someone new must not see more than the actor, who is limited by a rule of their own', () => {
    const { world, app, salary, manager, puts } = setUp();
    world.fieldRule(manager, salary, 'hidden');
    const viewers = world.group();
    world.grant(viewers, app, 'viewer');
    expect(puts([viewers], newId('user'))).toEqual(['rule']);
  });
  it('counts what is in the trash, because it can be restored', () => {
    const { world, elsewhere, puts } = setUp();
    const app = world.base(elsewhere);
    const group = world.group();
    world.grant(group, app, 'owner');
    world.trash('base', app.id);
    expect(puts([group])).toContain('access.manage');
  });
  it('treats a suspended person like an active one, because they can be restored', () => {
    const { world, elsewhere, target, puts } = setUp();
    world.setStatus(target, 'suspended');
    const group = world.group();
    world.grant(group, elsewhere, 'viewer');
    expect(puts([group])).toContain('record.read');
  });
});

describe('grants', () => {
  function base() {
    const all = setUp();
    const { world, app } = all;
    const admin = world.user();
    world.grant(admin, app, world.role(90, [...VIEWER, 'record.update', 'access.manage']));
    return { ...all, admin };
  }
  const grant = (scope: Extract<RightsChange, { kind: 'grant' }>['scope'], userOrGroup: Id<'user'> | Id<'group'>, to: string | null): RightsChange => ({ kind: 'grant', scope, userOrGroup, to });
  it('nobody gives more than they have', () => {
    const { app, staff, target, admin, whats } = base();
    expect(whats(grant(app, target, 'viewer'), signedIn(admin))).toEqual([]);
    expect(whats(grant(app, target, 'commenter'), signedIn(admin))).toEqual(['comment.create']);
    expect(whats(grant(staff, target, 'owner'), signedIn(admin))).toContain('export');
  });
  it('an empty group is checked as if it had a member', () => {
    const { world, app, admin, manager } = base();
    const group = world.group();
    expect(world.service.exceeds(signedIn(admin), grant(app, group, 'commenter'))).toEqual([{ userId: group, scope: app, what: 'comment.create' }]);
    expect(world.service.exceeds(signedIn(manager), grant(app, group, 'editor'))).toEqual([]);
  });
  it('a role that something hides today is checked too', () => {
    const { world, app, target, admin, whats } = base();
    world.grant(world.group(target), app, world.role(99, ['record.read']));
    expect(whats(grant(app, target, 'commenter'), signedIn(admin))).toEqual(['comment.create']);
  });
  it('taking "No access" away gives back what is above', () => {
    const { world, ws, app, target, admin, whats } = base();
    world.grant(target, ws, 'owner');
    world.grant(target, app, 'none');
    expect(whats(grant(app, target, null), signedIn(admin))).toContain('export');
  });
  it('a place where the actor is shut out counts, also inside the base', () => {
    const { world, app, staff, target, admin, whats } = base();
    expect(whats(grant(app, target, 'viewer'), signedIn(admin))).toEqual([]);
    world.grant(admin, staff, 'none');
    expect(whats(grant(app, target, 'viewer'), signedIn(admin))).toEqual(['record.read', 'view.personal']);
  });
  it('separate permissions are checked although the person has no role yet', () => {
    const { world, app, target, admin, whats } = base();
    const change: RightsChange = { kind: 'separate', scope: app, userOrGroup: target, permission: 'export', given: true };
    expect(whats(change, signedIn(admin))).toEqual(['export']);
    const owner = world.user();
    world.grant(owner, app, 'owner');
    expect(whats(change, signedIn(owner))).toEqual([]);
    expect(whats({ kind: 'separate', scope: null, userOrGroup: target, permission: 'settings.manage', given: true })).toEqual(['settings.manage']);
  });
});

describe('custom roles', () => {
  it('changing a role that is used in other workspaces counts everyone who has it anywhere', () => {
    const { world, app, elsewhere, target, whats } = setUp();
    const role = world.role(30, ['record.read']);
    world.grant(target, app, role);
    const change: RightsChange = { kind: 'role', roleId: role, permissions: ['record.read', 'comment.create'] };
    expect(whats(change)).toEqual([]);
    world.grant(world.group(world.user()), elsewhere, role);
    expect(whats(change)).toEqual(['comment.create']);
  });
  it('a higher rank can make a role win', () => {
    const { world, app, target, whats } = setUp();
    const role = world.role(10, ['record.read', 'schema.manage']);
    world.grant(target, app, role);
    world.grant(world.group(target), app, 'viewer');
    const permissions = ['record.read', 'schema.manage'] as const;
    expect(whats({ kind: 'role', roleId: role, permissions })).toEqual([]);
    expect(whats({ kind: 'role', roleId: role, permissions, rank: 50 })).toEqual(['schema.manage']);
  });
  it('a role nobody has, or that does not exist, gives nobody anything', () => {
    const { world, whats } = setUp();
    expect(whats({ kind: 'role', roleId: world.role(10, []), permissions: ['export'] })).toEqual([]);
    expect(whats({ kind: 'role', roleId: newId('role'), permissions: ['export'] })).toEqual([]);
  });
});

describe('acting on an account: reset links, restoring, second factor, removing', () => {
  const account = (userId: Id<'user'>, action: Extract<RightsChange, { kind: 'account' }>['action'] = 'resetLink'): RightsChange => ({ kind: 'account', userId, action });
  it('needs at least the rights of the person, also while they are suspended', () => {
    const { world, app, elsewhere, target, whats } = setUp();
    world.grant(target, app, 'viewer');
    expect(whats(account(target))).toEqual([]);
    world.grant(target, elsewhere, 'viewer');
    world.setStatus(target, 'suspended');
    for (const action of ['resetLink', 'restore', 'removeSecondFactor', 'remove'] as const) expect(whats(account(target, action))).toEqual(['record.read', 'view.personal']);
  });
  it('covers the installation', () => {
    const { world, target, whats } = setUp();
    world.permit(target, null, 'settings.manage');
    expect(whats(account(target))).toEqual(['settings.manage']);
  });
  it('covers records that only the person sees through "current user"', () => {
    const { world, app, staff, boss, target, whats } = setUp();
    world.grant(target, app, 'viewer');
    world.recordRule(everyone, staff, is(boss, { actor: 'currentUser' }));
    expect(whats(account(target))).toEqual(['rule']);
  });
  it('covers fields the actor cannot see', () => {
    const { world, app, salary, manager, target, whats } = setUp();
    world.grant(target, app, 'viewer');
    world.fieldRule(manager, salary, 'hidden');
    expect(whats(account(target))).toEqual(['rule']);
  });
  it('removing counts what colleagues see afterwards, also when it is the own account', () => {
    const { world, app, staff, boss, target, manager, whats } = setUp();
    world.group(manager, target);
    world.recordRule(everyone, staff, { match: 'all', items: [{ fieldId: boss, operator: 'isNoneOf', value: { actor: 'usersInMyGroups' } }] });
    expect(whats(account(target, 'remove'))).toEqual(['rule']);
    expect(whats(account(target, 'restore'))).toEqual([]);
    expect(whats(account(manager, 'remove'))).toEqual([]);
    world.grant(target, app, 'viewer');
    expect(whats(account(manager, 'remove'))).toEqual(['rule']);
  });
  it('is no question for the own account', () => {
    const { world, staff, manager, whats } = setUp();
    world.recordRule(manager, staff, 'none');
    expect(whats(account(manager))).toEqual([]);
  });
});

describe('an actor without rights', () => {
  it('cannot give anything: suspended, form link, view as', () => {
    const { world, app, target, manager, whats } = setUp();
    const group = world.group();
    world.grant(group, app, 'viewer');
    const change: RightsChange = { kind: 'membership', userId: target, groupIds: [group] };
    expect(whats(change, { kind: 'formLink', formLinkId: newId('formLink'), formId: newId('view') })).toContain('record.read');
    world.setStatus(manager, 'suspended');
    expect(whats(change)).toContain('record.read');
  });
});
