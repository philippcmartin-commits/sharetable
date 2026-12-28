import { describe, expect, it } from 'vitest';
import { INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS, newId } from '@sharetable/shared';
import type { Actor, Id } from '@sharetable/shared';
import { createWorld, everyone, is, signedIn, smallOffice, viewAs } from './world.ts';

const all = [...SCOPED_PERMISSIONS, ...INSTALLATION_PERMISSIONS];

describe('accounts', () => {
  it.each(['suspended', 'removed'])('a %s user has nothing', (status) => {
    const world = createWorld();
    const { ws, staff } = smallOffice(world);
    const user = world.user();
    world.grant(user, ws, 'owner');
    world.permit(user, null, 'users.manage');
    world.setStatus(user, status);
    expect(world.can(user, 'record.read', staff)).toBe(false);
    expect(world.can(user, 'users.manage', null)).toBe(false);
    const gate = world.service.createGate(signedIn(user), { via: 'base' }, 'app');
    expect(gate).toMatchObject({ userId: null, readOnly: true, usersInMyGroups: new Set() });
    expect(gate.table(staff.id).recordFilters).toEqual([]);
  });
  it('an unknown user or an unknown kind of actor has nothing', () => {
    const world = createWorld();
    const { ws } = smallOffice(world);
    expect(world.can(newId('user'), 'record.read', ws)).toBe(false);
    expect(world.can({ kind: 'root' } as never, 'record.read', ws)).toBe(false);
  });
});

describe('tokens', () => {
  function setUp() {
    const world = createWorld();
    const office = smallOffice(world);
    const other = world.base(office.ws);
    const user = world.user();
    world.grant(user, office.ws, 'owner');
    INSTALLATION_PERMISSIONS.forEach((permission) => world.permit(user, null, permission));
    return { world, ...office, other, user };
  }
  it('have the rights of the owner, limited to their bases', () => {
    const { world, ws, app, staff, other, user } = setUp();
    const token = world.token(user, [app.id], true);
    expect([world.can(token, 'record.update', staff), world.can(token, 'schema.manage', app)]).toEqual([true, true]);
    expect([world.can(token, 'record.read', other), world.can(token, 'record.read', ws)]).toEqual([false, false]);
  });
  it('never manage access, users, settings or tokens', () => {
    const { world, app, user } = setUp();
    const token = world.token(user, [app.id], true);
    for (const permission of ['access.manage', 'token.create'] as const) expect(world.can(token, permission, app), permission).toBe(false);
    for (const permission of INSTALLATION_PERMISSIONS) expect(world.can(token, permission, null), permission).toBe(false);
  });
  it('only read when they cannot write', () => {
    const { world, app, staff, user, name } = setUp();
    const token = world.token(user, [app.id], false);
    expect(SCOPED_PERMISSIONS.filter((permission) => world.can(token, permission, staff))).toEqual(['record.read', 'export']);
    const gate = world.service.createGate(token, { via: 'base' }, 'api');
    expect(gate).toMatchObject({ readOnly: true, userId: user, cause: { userId: user, via: 'api', tokenId: token.tokenId } });
    expect(gate.table(staff.id).fields.get(name)).toBe('readOnly');
  });
  it('never have more than the owner', () => {
    const { world, app, staff } = setUp();
    const viewer = world.user();
    world.grant(viewer, app, 'viewer');
    expect(world.can(world.token(viewer, [app.id], true), 'record.update', staff)).toBe(false);
  });
  it('of a suspended owner have no rights', () => {
    const { world, app, staff, user } = setUp();
    const token = world.token(user, [app.id], true);
    world.setStatus(user, 'suspended');
    expect(world.can(token, 'record.read', staff)).toBe(false);
  });
  it('cannot claim more than what is stored: another base, writing, another owner, a deleted token', () => {
    const { world, app, staff, other, user } = setUp();
    const token = world.token(user, [app.id], false);
    expect(world.can({ ...token, baseIds: [app.id, other.id] }, 'record.read', other)).toBe(false);
    expect(world.can({ ...token, canWrite: true }, 'record.update', staff)).toBe(false);
    const poor = world.token(world.user(), [app.id], true);
    expect(world.can({ ...poor, userId: user }, 'record.read', staff)).toBe(false);
    world.run('DELETE FROM api_tokens WHERE id = ?', token.tokenId);
    expect(world.can(token, 'record.read', staff)).toBe(false);
  });
});

describe('view as this user', () => {
  function setUp() {
    const world = createWorld();
    const office = smallOffice(world);
    const other = world.base(office.ws);
    const [admin, colleague] = [world.user(), world.user()];
    world.grant(admin, office.app, 'owner');
    world.grant(colleague, office.ws, 'editor');
    return { world, ...office, other, admin, colleague, actor: viewAs(admin, colleague, office.app.id) };
  }
  it('has the rights of the other person, reading only, in this base only', () => {
    const { world, ws, staff, other, name, salary, actor, colleague, admin } = setUp();
    world.fieldRule(colleague, salary, 'hidden');
    expect(all.filter((permission) => world.can(actor, permission, staff))).toEqual(['record.read']);
    expect([world.can(actor, 'record.read', other), world.can(actor, 'record.read', ws)]).toEqual([false, false]);
    const gate = world.service.createGate(actor, { via: 'base' }, 'app');
    expect(gate).toMatchObject({ userId: colleague, readOnly: true, cause: { userId: admin } });
    expect([gate.table(staff.id).fields.get(name), gate.table(staff.id).fields.get(salary)]).toEqual(['readOnly', 'hidden']);
  });
  it('ends when the admin lost access.manage or was suspended', () => {
    const first = setUp();
    first.world.run("UPDATE role_grants SET role = 'creator' WHERE principal_id = ?", first.admin);
    expect(first.world.can(first.actor, 'record.read', first.staff)).toBe(false);
    const second = setUp();
    second.world.setStatus(second.admin, 'suspended');
    expect(second.world.can(second.actor, 'record.read', second.staff)).toBe(false);
  });
  it('does not open a table the admin is shut out of', () => {
    const { world, staff, admin, actor } = setUp();
    world.grant(admin, staff, 'none');
    expect(world.can(actor, 'record.read', staff)).toBe(false);
  });
  it('shows nothing for a suspended person and nothing of a base in the trash', () => {
    const { world, app, staff, colleague, actor } = setUp();
    world.setStatus(colleague, 'suspended');
    expect(world.can(actor, 'record.read', staff)).toBe(false);
    world.setStatus(colleague, 'active');
    world.trash('base', app.id);
    expect(world.can(actor, 'record.read', staff)).toBe(false);
  });
});

describe('actors without a person', () => {
  it('automations have full rights in their base and none outside it', () => {
    const world = createWorld();
    const { ws, app, staff, salary } = smallOffice(world);
    const other = world.table(world.base(ws));
    world.fieldRule(everyone, salary, 'hidden');
    world.recordRule(everyone, staff, 'none');
    const startedBy = world.user();
    const actor: Actor = { kind: 'automation', automationId: newId('automation'), runId: newId('run'), baseId: app.id, startedBy, depth: 2 };
    for (const permission of SCOPED_PERMISSIONS) expect([world.can(actor, permission, staff), world.can(actor, permission, other), world.can(actor, permission, ws)], permission).toEqual([true, false, false]);
    for (const permission of INSTALLATION_PERMISSIONS) expect(world.can(actor, permission, null)).toBe(false);
    const gate = world.service.createGate(actor, { via: 'base' }, 'automation');
    expect(gate).toMatchObject({ userId: null, readOnly: false, cause: { userId: startedBy, via: 'automation', automation: { depth: 2 } } });
    expect(gate.table(staff.id)).toMatchObject({ recordFilters: null, fields: new Map([...gate.table(staff.id).fields.keys()].map((id) => [id, 'editable'])) });
    expect(gate.table(other.id).recordFilters).toEqual([]);
  });
  it('the system has per reason only what it needs, and nothing about access', () => {
    const world = createWorld();
    const { staff, ws } = smallOffice(world);
    const allowed = (reason: 'migration' | 'import' | 'schedule' | 'backup') => all.filter((permission) => world.can({ kind: 'system', reason }, permission, staff));
    expect(allowed('backup')).toEqual(['record.read']);
    expect(allowed('schedule')).toEqual(['record.read']);
    for (const reason of ['migration', 'import'] as const) {
      expect(allowed(reason)).toEqual(expect.arrayContaining(['record.create', 'schema.manage']));
      for (const permission of ['access.manage', 'token.create', 'export', 'form.publishLink', 'users.manage'] as const) expect(allowed(reason)).not.toContain(permission);
      expect(world.can({ kind: 'system', reason }, 'users.manage', null)).toBe(false);
    }
    world.trash('workspace', ws.id);
    expect(allowed('backup')).toEqual([]);
  });
  it('a form link has nothing, also with a table by ID', () => {
    const world = createWorld();
    const { ws, app, staff } = smallOffice(world);
    const actor: Actor = { kind: 'formLink', formLinkId: newId('formLink'), formId: newId('view') };
    for (const scope of [ws, app, staff]) for (const permission of SCOPED_PERMISSIONS) expect(world.can(actor, permission, scope)).toBe(false);
    expect(world.service.createGate(actor, { via: 'base' }, 'form')).toMatchObject({ readOnly: true, userId: null });
  });
});

describe('the gate', () => {
  it('knows the members of my groups, and forgets nothing until the next request', () => {
    const world = createWorld();
    const { app, staff } = smallOffice(world);
    const [ada, ben, cleo]: Id<'user'>[] = [world.user(), world.user('suspended'), world.user()] as [Id<'user'>, Id<'user'>, Id<'user'>];
    world.group(ada!, ben!);
    world.group(cleo!);
    const grant = world.grant(ada!, app, 'editor');
    const gate = world.service.createGate(signedIn(ada!), { via: 'base' }, 'app');
    expect(gate.usersInMyGroups).toEqual(new Set([ada, ben]));
    expect(gate.table(staff.id).permissions.has('record.update')).toBe(true);
    world.run('DELETE FROM role_grants WHERE id = ?', grant);
    expect(gate.table(staff.id)).toBe(gate.table(staff.id));
    expect(world.service.createGate(signedIn(ada!), { via: 'base' }, 'app').table(staff.id).permissions.size).toBe(0);
  });
  it('gives current filters to the data layer', () => {
    const world = createWorld();
    const { app, staff, boss } = smallOffice(world);
    const user = world.user();
    world.grant(user, app, 'viewer');
    const own = is(boss, { actor: 'currentUser' });
    world.recordRule(everyone, staff, own);
    expect(world.service.createGate(signedIn(user), { via: 'base' }, 'app').table(staff.id).recordFilters).toEqual([own]);
  });
});
