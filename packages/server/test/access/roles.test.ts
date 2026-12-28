import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Scope, ScopedPermission } from '@sharetable/shared';
import { createWorld, signedIn, smallOffice, VIEWER } from './world.ts';
import type { RoleRef } from '../../src/data/access/rows.ts';

type Level = 'workspace' | 'base' | 'table' | 'interface';
type Given = [who: 'user' | 'group' | 'group2', level: Level, role: RoleRef];

/** The strongest built-in role someone has, read from what they can do. */
function strongest(can: (permission: ScopedPermission) => boolean): string {
  if (can('access.manage')) return 'owner';
  if (can('schema.manage')) return 'creator';
  if (can('record.update')) return 'editor';
  if (can('comment.create')) return 'commenter';
  return can('record.read') ? 'viewer' : 'nothing';
}

describe('roles', () => {
  const cases: [rule: string, given: Given[], expected: Partial<Record<Level, string>>][] = [
    ['nothing is allowed unless a rule allows it', [], { workspace: 'nothing', base: 'nothing', table: 'nothing', interface: 'nothing' }],
    ['a role counts below its level', [['user', 'workspace', 'editor']], { workspace: 'editor', base: 'editor', table: 'editor', interface: 'editor' }],
    ['a role does not count above its level', [['user', 'base', 'editor']], { workspace: 'nothing', base: 'editor', table: 'editor' }],
    ['grants of groups count like own ones', [['group', 'base', 'creator']], { base: 'creator', table: 'creator' }],
    ['the lowest level replaces the levels above, also with less', [['user', 'workspace', 'owner'], ['user', 'table', 'viewer']], { base: 'owner', table: 'viewer', interface: 'owner' }],
    ['the lowest level replaces the levels above, also from a group', [['user', 'workspace', 'owner'], ['group', 'base', 'viewer']], { workspace: 'owner', base: 'viewer', table: 'viewer' }],
    ['on one level the highest rank applies', [['user', 'base', 'viewer'], ['group', 'base', 'editor'], ['group2', 'base', 'commenter']], { base: 'editor' }],
    ['"No access" of a group loses against a higher role on its level', [['group', 'base', 'none'], ['group2', 'base', 'viewer']], { base: 'viewer' }],
    ['"No access" of a group replaces the levels above', [['user', 'workspace', 'owner'], ['group', 'base', 'none']], { workspace: 'owner', base: 'nothing' }],
    ['"No access" given directly wins on its level', [['user', 'base', 'none'], ['group', 'base', 'owner']], { base: 'nothing', table: 'nothing' }],
    ['"No access" given directly wins against group grants on lower levels', [['user', 'workspace', 'none'], ['group', 'base', 'editor'], ['group2', 'table', 'owner']], { base: 'nothing', table: 'nothing' }],
    ['a direct role on a lower level replaces "No access"', [['user', 'workspace', 'none'], ['user', 'base', 'editor']], { workspace: 'nothing', base: 'editor', table: 'editor' }],
    ['after direct "No access" only direct roles count, even below one', [['user', 'workspace', 'none'], ['user', 'base', 'viewer'], ['group', 'base', 'owner'], ['group2', 'table', 'editor']], { base: 'viewer', table: 'viewer' }],
    ['"No access" given directly beats group grants above it', [['group', 'workspace', 'owner'], ['user', 'base', 'none']], { workspace: 'owner', base: 'nothing' }],
    ['a role on one table opens that table only', [['user', 'table', 'editor']], { workspace: 'nothing', base: 'nothing', table: 'editor', interface: 'nothing' }],
    ['a role on an interface does not open the base', [['user', 'interface', 'owner']], { workspace: 'nothing', base: 'nothing', table: 'nothing', interface: 'owner' }],
  ];
  it.each(cases)('%s', (_rule, given, expected) => {
    const world = createWorld();
    const { ws, app, staff, portal } = smallOffice(world);
    const scopes: Record<Level, Scope> = { workspace: ws, base: app, table: staff, interface: portal };
    const user = world.user();
    const people = { user, group: world.group(user), group2: world.group(user) };
    for (const [who, level, role] of given) world.grant(people[who], scopes[level], role);
    for (const [level, role] of Object.entries(expected)) expect(strongest((permission) => world.can(user, permission, scopes[level as Level])), level).toBe(role);
  });

  it('two custom roles of the same rank on one level: the permissions of both apply', () => {
    const world = createWorld();
    const { app } = smallOffice(world);
    const user = world.user();
    world.grant(user, app, world.role(30, ['record.read']));
    world.grant(world.group(user), app, world.role(30, ['comment.create']));
    world.grant(world.group(user), app, world.role(29, ['record.delete']));
    expect([world.can(user, 'record.read', app), world.can(user, 'comment.create', app), world.can(user, 'record.delete', app)]).toEqual([true, true, false]);
  });
  it('an unknown role or permission gives nothing and still replaces the level above', () => {
    const world = createWorld();
    const { ws, app } = smallOffice(world);
    const user = world.user();
    world.grant(user, ws, 'owner');
    world.grant(user, app, newId('role'));
    expect(world.can(user, 'record.read', app)).toBe(false);
    const odd = world.role(50, ['record.read', 'users.manage' as never, 'toString' as never]);
    const other = world.user();
    world.grant(other, app, odd);
    expect([...world.service.table(signedIn(other), { via: 'base' }, newId('table')).permissions]).toEqual([]);
    expect(world.can(other, 'users.manage', null)).toBe(false);
  });
});

describe('separate permissions', () => {
  it('belong to Owners only, until someone grants them', () => {
    const world = createWorld();
    const { app, staff } = smallOffice(world);
    const [owner, creator] = [world.user(), world.user()];
    world.grant(owner, app, 'owner');
    world.grant(creator, app, 'creator');
    expect([world.can(owner, 'export', staff), world.can(creator, 'export', staff)]).toEqual([true, false]);
    world.permit(world.group(creator), staff, 'export');
    expect([world.can(creator, 'export', staff), world.can(creator, 'export', app)]).toEqual([true, false]);
  });
  it('work only where the user also has a role other than "No access"', () => {
    const world = createWorld();
    const { ws, app, staff } = smallOffice(world);
    const user = world.user();
    world.permit(user, ws, 'export');
    expect(world.can(user, 'export', app)).toBe(false);
    world.grant(user, app, 'viewer');
    expect([world.can(user, 'export', app), world.can(user, 'export', ws)]).toEqual([true, false]);
    world.grant(user, staff, 'none');
    expect(world.can(user, 'export', staff)).toBe(false);
  });
  it('can be part of a custom role', () => {
    const world = createWorld();
    const { app } = smallOffice(world);
    const user = world.user();
    world.grant(user, app, world.role(20, [...VIEWER, 'export']));
    expect(world.can(user, 'export', app)).toBe(true);
  });
});

describe('installation permissions', () => {
  it('are in no role, not even Owner, and need no role', () => {
    const world = createWorld();
    const { ws } = smallOffice(world);
    const [owner, manager] = [world.user(), world.user()];
    world.grant(owner, ws, 'owner');
    world.permit(world.group(manager), null, 'users.manage');
    expect([world.can(owner, 'users.manage', null), world.can(owner, 'settings.manage', null)]).toEqual([false, false]);
    expect([world.can(manager, 'users.manage', null), world.can(manager, 'settings.manage', null)]).toEqual([true, false]);
  });
  it('apply to the installation, scoped ones inside a scope; the wrong combination is refused', () => {
    const world = createWorld();
    const { ws } = smallOffice(world);
    const user = world.user();
    world.grant(user, ws, 'owner');
    world.permit(user, null, 'users.manage');
    expect([world.can(user, 'users.manage', ws), world.can(user, 'record.read', null)]).toEqual([false, false]);
  });
});

describe('trash and missing things', () => {
  it.each(['workspace', 'base', 'table'] as const)('a table is closed when its %s is in the trash', (level) => {
    const world = createWorld();
    const { ws, app, staff } = smallOffice(world);
    const user = world.user();
    world.grant(user, ws, 'owner');
    world.grant(user, staff, 'owner');
    expect(world.service.table(signedIn(user), { via: 'base' }, staff.id).fields.size).toBe(3);
    world.trash(level, { workspace: ws, base: app, table: staff }[level].id);
    expect(world.can(user, 'record.read', staff)).toBe(false);
    expect(world.service.table(signedIn(user), { via: 'base' }, staff.id)).toMatchObject({ permissions: new Set(), fields: new Map(), recordFilters: [] });
  });
  it('a missing place is closed without an error', () => {
    const world = createWorld();
    const user = world.user();
    expect(world.can(user, 'record.read', { level: 'table', id: newId('table') })).toBe(false);
  });
});

describe('reasons', () => {
  it('name the deciding grant, also for a refusal', () => {
    const world = createWorld();
    const { ws, app, staff } = smallOffice(world);
    const user = world.user();
    const editor = world.grant(world.group(user), ws, 'editor');
    expect(world.service.can(signedIn(user), 'record.update', app).reasons).toEqual([{ text: 'Role "Editor" on the workspace, given to a group', level: 'workspace', grantId: editor }]);
    const none = world.grant(user, staff, 'none');
    expect(world.service.can(signedIn(user), 'record.read', staff)).toEqual({ allowed: false, reasons: [{ text: 'No access on the table, given directly', level: 'table', grantId: none }] });
    const separate = world.permit(user, app, 'export');
    expect(world.service.can(signedIn(user), 'export', app).reasons).toMatchObject([{ grantId: separate }]);
    expect(world.service.can(signedIn(world.user()), 'record.read', app).reasons).toMatchObject([{ level: 'default' }]);
  });
});
