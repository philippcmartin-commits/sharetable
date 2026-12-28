import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ApiErrorCode, Id } from '@sharetable/shared';
import { keepingHolders } from '../../src/access/holders.ts';
import { createWorld, everyone, is, principal, signedIn, smallOffice, viewAs, VIEWER } from './world.ts';

const refused = (work: () => unknown): ApiErrorCode | 'worked' => {
  try { work(); return 'worked'; } catch (error) {
    if (error instanceof Error && 'code' in error) return error.code as ApiErrorCode;
    throw error;
  }
};
function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const [owner, person] = [world.user(), world.user()];
  const ownerGrant = world.grant(owner, office.ws, 'owner');
  const { changes } = world;
  const give = (scope: Parameters<typeof changes.grantRole>[2]['scope'], role: string, to: Id<'user'> | Id<'group'> = person, by = owner) =>
    changes.grantRole(signedIn(by), scope.level === 'workspace' ? scope : office.app, { principal: principal(to), scope, role: role as 'viewer' });
  return { world, ...office, owner, ownerGrant, person, changes, give };
}

describe('giving and taking roles', () => {
  it('gives, replaces and takes, and returns the people it is about', () => {
    const { world, app, staff, person, owner, changes, give } = setUp();
    const first = give(app, 'viewer');
    expect(first.affected).toEqual([person]);
    expect(world.can(person, 'record.read', staff)).toBe(true);
    expect(give(app, 'editor')).toEqual(first);
    // The same once more changes nothing, so nobody has to sign in again.
    expect(give(app, 'editor')).toEqual({ id: first.id, affected: [], losing: [] });
    expect(world.count('SELECT count(*) AS n FROM role_grants')).toBe(2);
    expect(world.db.prepare('SELECT created_by, created_at FROM role_grants WHERE id = ?').get(first.id)).toEqual({ created_by: owner, created_at: '2026-12-25T12:00:00.000Z' });
    const members = [world.user(), world.user('suspended')];
    expect(give(app, 'viewer', world.group(...members)).affected).toEqual(members.sort());
    expect(changes.revokeRole(signedIn(owner), app, first.id).affected).toEqual([person]);
    expect(world.can(person, 'record.read', staff)).toBe(false);
  });
  it('the grant lies inside the scope of the path; a workspace includes everything in it', () => {
    const { world, ws, app, staff, owner, person, changes } = setUp();
    const other = world.table(world.base(ws));
    const grant = (path: typeof ws | typeof app, scope: typeof ws | typeof app | typeof staff) =>
      refused(() => changes.grantRole(signedIn(owner), path, { principal: principal(person), scope, role: 'viewer' }));
    expect([grant(app, other), grant(app, ws), grant(ws, app)]).toEqual(['notFound', 'notFound', 'worked']);
    const foreign = world.grant(person, other, 'viewer');
    expect(refused(() => changes.revokeRole(signedIn(owner), app, foreign))).toBe('notFound');
    world.trash('table', staff.id);
    expect(grant(app, staff)).toBe('notFound');
  });
  it('an interface of the base belongs to its path', () => {
    const { world, portal, person, give } = setUp();
    give(portal, 'viewer');
    expect(world.can(person, 'record.read', portal)).toBe(true);
  });
  it('what someone cannot see is not found, what they see but may not manage is not allowed', () => {
    const { world, app, staff, portal, person, give } = setUp();
    const to = world.user();
    expect(refused(() => give(app, 'viewer', to, person))).toBe('notFound');
    world.grant(person, portal, 'owner');
    expect(refused(() => give(app, 'viewer', to, person))).toBe('notFound');
    world.grant(person, staff, 'viewer');
    expect(refused(() => give(app, 'viewer', to, person))).toBe('notAllowed');
  });
  it('only a signed-in person changes rights: no token, not while viewing as someone, no automation', () => {
    const { world, app, owner, person, changes } = setUp();
    const input = { principal: principal(person), scope: app, role: 'viewer' } as const;
    for (const actor of [world.token(owner, [app.id], true), viewAs(owner, person, app.id), { kind: 'system', reason: 'import' } as const]) {
      expect(refused(() => changes.grantRole(actor, app, input))).toBe('notAllowed');
    }
  });
  it('the principal exists and is active, and the role exists', () => {
    const { world, app, give } = setUp();
    expect(refused(() => give(app, 'viewer', newId('user')))).toBe('notFound');
    expect(refused(() => give(app, 'viewer', newId('group')))).toBe('notFound');
    expect(refused(() => give(app, 'viewer', world.user('removed')))).toBe('notFound');
    expect(refused(() => give(app, 'viewer', world.user('suspended')))).toBe('invalidValue');
    expect(refused(() => give(app, newId('role')))).toBe('notFound');
  });
  it('nobody gives or takes more than they have', () => {
    const { world, app, owner, person, changes, give } = setUp();
    const admin = world.user();
    world.grant(admin, app, world.role(90, [...VIEWER, 'access.manage']));
    expect(refused(() => give(app, 'editor', person, admin))).toBe('notAllowed');
    expect(refused(() => give(app, 'viewer', person, admin))).toBe('worked');
    // The Owner has more, so this admin can neither lower nor remove them, directly or through a group.
    expect(refused(() => give(app, 'viewer', owner, admin))).toBe('notAllowed');
    expect(refused(() => give(app, 'viewer', world.group(owner), admin))).toBe('notAllowed');
    const strong = world.user();
    const grant = world.grant(strong, app, 'owner');
    expect(refused(() => changes.revokeRole(signedIn(admin), app, grant))).toBe('notAllowed');
    expect(world.can(strong, 'export', app)).toBe(true);
  });
});

describe('the last ones stay', () => {
  it('the last Owner of a workspace cannot be removed or replaced, and nothing is written', () => {
    const { world, ws, owner, ownerGrant, changes, give } = setUp();
    expect(refused(() => changes.revokeRole(signedIn(owner), ws, ownerGrant))).toBe('conflict');
    expect(refused(() => give(ws, 'editor', owner))).toBe('conflict');
    expect(world.can(owner, 'access.manage', ws)).toBe(true);
    const suspended = world.user('suspended');
    world.grant(suspended, ws, 'owner');
    expect(refused(() => changes.revokeRole(signedIn(owner), ws, ownerGrant))).toBe('conflict');
    world.grant(world.group(world.user()), ws, 'owner');
    expect(refused(() => changes.revokeRole(signedIn(owner), ws, ownerGrant))).toBe('worked');
  });
  it('the last holder of each installation permission stays', () => {
    const { world, owner, person, changes } = setUp();
    const users = world.permit(owner, null, 'users.manage');
    const settings = world.permit(owner, null, 'settings.manage');
    expect(refused(() => changes.revokeInstallation(signedIn(owner), settings))).toBe('conflict');
    changes.grantInstallation(signedIn(owner), { principal: principal(person), permission: 'users.manage' });
    expect(refused(() => changes.revokeInstallation(signedIn(owner), users))).toBe('worked');
  });
  it('can be used around suspending someone or emptying a group', () => {
    const { world, ws, owner, ownerGrant } = setUp();
    expect(refused(() => keepingHolders(world.store, () => world.setStatus(owner, 'suspended')))).toBe('conflict');
    expect(world.can(owner, 'access.manage', ws)).toBe(true);
    const [a, b] = [world.user(), world.user()];
    const owners = world.group(a, b);
    world.grant(owners, ws, 'owner');
    world.run('DELETE FROM role_grants WHERE id = ?', ownerGrant);
    expect(refused(() => keepingHolders(world.store, () => world.leave(owners, a)))).toBe('worked');
    expect(refused(() => keepingHolders(world.store, () => world.leave(owners, b)))).toBe('conflict');
  });
});

describe('separate and installation permissions', () => {
  it('are given and taken by people who have them', () => {
    const { world, app, staff, owner, person, changes, give } = setUp();
    give(app, 'viewer');
    const input = { principal: principal(person), scope: staff, permission: 'export' } as const;
    const { id } = changes.grantSeparate(signedIn(owner), app, input);
    expect(changes.grantSeparate(signedIn(owner), app, input)).toEqual({ id, affected: [], losing: [] });
    expect([world.can(person, 'export', staff), world.can(person, 'export', app)]).toEqual([true, false]);
    const admin = world.user();
    world.grant(admin, app, world.role(90, [...VIEWER, 'access.manage']));
    expect(refused(() => changes.grantSeparate(signedIn(admin), app, { ...input, scope: app }))).toBe('notAllowed');
    expect(refused(() => changes.revokeSeparate(signedIn(admin), app, id))).toBe('notAllowed');
    expect(changes.revokeSeparate(signedIn(owner), app, id).affected).toEqual([person]);
    expect(world.can(person, 'export', staff)).toBe(false);
  });
  it('of the installation need users.manage and are not reachable through a base', () => {
    const { world, app, owner, person, changes } = setUp();
    expect(refused(() => changes.listInstallation(signedIn(owner)))).toBe('notAllowed');
    const grant = world.permit(owner, null, 'users.manage');
    expect(changes.listInstallation(signedIn(owner)).map((one) => one.id)).toEqual([grant]);
    expect(refused(() => changes.revokeSeparate(signedIn(owner), app, grant))).toBe('notFound');
    expect(refused(() => changes.grantInstallation(signedIn(owner), { principal: principal(person), permission: 'settings.manage' }))).toBe('notAllowed');
    const scoped = world.permit(person, app, 'export');
    expect(refused(() => changes.revokeInstallation(signedIn(owner), scoped))).toBe('notFound');
  });
});

describe('field and record rules', () => {
  it('are saved, replaced and removed, and return who is touched', () => {
    const { world, app, staff, salary, owner, person, changes, give } = setUp();
    give(app, 'viewer');
    world.user();
    const { id, affected } = changes.setFieldRule(signedIn(owner), app.id, { principal: everyone, fieldId: salary, access: 'hidden' });
    expect(affected.sort()).toEqual([owner, person].sort());
    const read = () => world.service.table(signedIn(person), { via: 'base' }, staff.id);
    expect(read().fields.get(salary)).toBe('hidden');
    expect(changes.setFieldRule(signedIn(owner), app.id, { principal: everyone, fieldId: salary, access: 'readOnly' }).id).toBe(id);
    const own = changes.setRecordRule(signedIn(owner), app.id, { principal: principal(person), tableId: staff.id, records: is(salary, 3) });
    expect([own.affected, read().recordFilters]).toEqual([[person], [is(salary, 3)]]);
    changes.removeRule(signedIn(owner), app.id, own.id);
    expect(read().recordFilters).toBeNull();
  });
  it('a filter only uses fields of that table, with conditions that fit them', () => {
    const { world, app, staff, name, salary, boss, owner, changes } = setUp();
    const other = world.field(world.table(app));
    const gone = world.field(staff);
    world.trash('field', gone);
    const lookup = world.field(staff, 'lookup', { linkFieldId: name, targetFieldId: salary, filter: null });
    const broken = world.field(staff, 'lookup', { linkFieldId: name, targetFieldId: gone, filter: null });
    const set = (records: unknown) => refused(() => changes.setRecordRule(signedIn(owner), app.id, { principal: everyone, tableId: staff.id, records: records as 'all' }));
    expect(['all', 'none', is(name, 'x'), is(boss, { actor: 'currentUser' }), is(lookup, 4)].map(set)).toEqual(Array(5).fill('worked'));
    const text = (fieldId: Id<'field'>, operator: string) => ({ match: 'all', items: [{ fieldId, operator, value: 'x' }] });
    expect([is(other, 'x'), is(gone, 'x'), is(broken, 'x'), text(salary, 'contains'), text(lookup, 'startsWith'), { match: 'all', items: [] }].map(set)).toEqual(Array(6).fill('invalidValue'));
  });
  it('belong to the base in the path and need access.manage there and on the table', () => {
    const { world, ws, app, staff, name, owner, person, changes, give } = setUp();
    const rule = { principal: everyone, fieldId: name, access: 'hidden' } as const;
    const second = world.base(ws);
    expect(refused(() => changes.setFieldRule(signedIn(owner), second.id, rule))).toBe('notFound');
    const stored = world.recordRule(everyone, staff, 'none');
    expect(refused(() => changes.removeRule(signedIn(owner), second.id, stored))).toBe('notFound');
    expect(refused(() => changes.setFieldRule(signedIn(person), app.id, rule))).toBe('notFound');
    give(app, 'creator');
    expect(refused(() => changes.setFieldRule(signedIn(person), app.id, rule))).toBe('notAllowed');
    world.grant(owner, staff, 'none');
    expect(refused(() => changes.setFieldRule(signedIn(owner), app.id, rule))).toBe('notFound');
    expect(changes.listAccess(signedIn(owner), app).recordRules).toEqual([]);
  });
  it('name only people, groups and roles that exist', () => {
    const { app, name, owner, changes } = setUp();
    for (const whom of [principal(newId('user')), principal(newId('group')), { type: 'role', id: newId('role') } as const]) {
      expect(refused(() => changes.setFieldRule(signedIn(owner), app.id, { principal: whom, fieldId: name, access: 'hidden' }))).toBe('notFound');
    }
  });
});

describe('lists', () => {
  it('show a base with tables, interfaces and rules, and a workspace with everything in it but no rules', () => {
    const { world, ws, app, staff, portal, name, owner, ownerGrant, person, changes } = setUp();
    const grants = [world.grant(person, app, 'viewer'), world.grant(person, staff, 'viewer'), world.grant(person, portal, 'viewer')];
    const gone = world.table(app);
    world.grant(person, gone, 'viewer');
    world.trash('table', gone.id);
    const rules = [world.fieldRule(everyone, name, 'hidden'), world.recordRule(everyone, staff, 'none')];
    const permission = world.permit(person, staff, 'export');
    const list = changes.listAccess(signedIn(owner), app);
    expect(list.roles.map((one) => one.id).sort()).toEqual(grants.sort());
    expect([list.permissions, list.fieldRules, list.recordRules].flat().map((one) => one.id).sort()).toEqual([permission, ...rules].sort());
    const whole = changes.listAccess(signedIn(owner), ws);
    expect(whole.roles.map((one) => one.id).sort()).toEqual([ownerGrant, ...grants].sort());
    expect(whole).toMatchObject({ permissions: [{ id: permission }], fieldRules: [], recordRules: [] });
    expect(refused(() => changes.listAccess(signedIn(person), app))).toBe('notAllowed');
    expect(refused(() => changes.listAccess(signedIn(world.user()), app))).toBe('notFound');
  });
});

describe('custom roles', () => {
  const input = { name: 'Reader', rank: 30, permissions: ['record.read'] as 'record.read'[] };
  it('need users.manage and a free name', () => {
    const { world, owner, changes } = setUp();
    expect(refused(() => changes.createRole(signedIn(owner), input))).toBe('notAllowed');
    world.permit(owner, null, 'users.manage');
    const { id } = changes.createRole(signedIn(owner), input);
    expect(refused(() => changes.createRole(signedIn(owner), { ...input, name: 'reader' }))).toBe('conflict');
    expect(refused(() => changes.updateRole(signedIn(owner), id, { ...input, name: 'READER' }))).toBe('worked');
    expect(refused(() => changes.updateRole(signedIn(owner), newId('role'), input))).toBe('notFound');
    expect(changes.listRoles().map((role) => role.name)).toEqual(['No access', 'Viewer', 'READER', 'Commenter', 'Editor', 'Creator', 'Owner']);
  });
  it('cannot look like a built-in role', () => {
    const { world, owner, changes } = setUp();
    world.permit(owner, null, 'users.manage');
    const { id } = changes.createRole(signedIn(owner), input);
    for (const name of ['Viewer', 'OWNER', 'no access', ' editor ', 'Ｏｗｎｅｒ']) {
      expect(refused(() => changes.createRole(signedIn(owner), { ...input, name })), name).toBe('conflict');
      expect(refused(() => changes.updateRole(signedIn(owner), id, { ...input, name })), name).toBe('conflict');
    }
  });
  it('are not changed for people in places where the actor has less', () => {
    const { world, app, owner, person, changes, give } = setUp();
    world.permit(owner, null, 'users.manage');
    const { id } = changes.createRole(signedIn(owner), input);
    give(app, id);
    const wider = { ...input, permissions: ['record.read', 'export'] as 'export'[] };
    expect(changes.updateRole(signedIn(owner), id, wider).affected).toEqual([person]);
    expect(changes.updateRole(signedIn(owner), id, { ...wider, name: 'Only another name' }).affected).toEqual([]);
    expect(changes.updateRole(signedIn(owner), id, { ...wider, rank: wider.rank + 1 }).affected).toEqual([person]);
    changes.updateRole(signedIn(owner), id, wider);
    expect(world.can(person, 'export', app)).toBe(true);
    world.grant(world.user(), world.workspace(), id);
    expect(refused(() => changes.updateRole(signedIn(owner), id, { ...input, permissions: ['record.read', 'export', 'comment.create'] }))).toBe('notAllowed');
    expect(refused(() => changes.updateRole(signedIn(owner), id, input))).toBe('notAllowed');
  });
  it('in use are not removed, also when only a rule names them', () => {
    const { world, app, name, owner, changes, give } = setUp();
    world.permit(owner, null, 'users.manage');
    const { id } = changes.createRole(signedIn(owner), input);
    const grant = give(app, id);
    expect(refused(() => changes.removeRole(signedIn(owner), id))).toBe('conflict');
    changes.revokeRole(signedIn(owner), app, grant.id);
    const rule = changes.setFieldRule(signedIn(owner), app.id, { principal: { type: 'role', id }, fieldId: name, access: 'hidden' });
    expect(refused(() => changes.removeRole(signedIn(owner), id))).toBe('conflict');
    changes.removeRule(signedIn(owner), app.id, rule.id);
    expect(refused(() => changes.removeRole(signedIn(owner), id))).toBe('worked');
  });
});

describe('transactions', () => {
  it('joins one that is already open, so the route can add its own work and take everything back', () => {
    const { world, app, person, give } = setUp();
    expect(() => world.store.transaction(() => { give(app, 'viewer'); throw new Error('later step failed'); })).toThrow('later step failed');
    expect(world.can(person, 'record.read', app)).toBe(false);
  });
});
