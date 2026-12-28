import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor } from '@sharetable/shared';
import { createWorld, signedIn, smallOffice, viewAs } from './world.ts';

describe('rights on something in the trash', () => {
  function setUp() {
    const world = createWorld();
    const office = smallOffice(world);
    const creator = world.user();
    world.grant(creator, office.app, 'creator');
    return { world, ...office, creator, may: world.service.canInTrash };
  }
  it.each(['table', 'base', 'workspace'] as const)('count for a table when the %s is there, while can says no', (kind) => {
    const { world, ws, app, staff, creator, may } = setUp();
    world.trash(kind, { table: staff.id, base: app.id, workspace: ws.id }[kind]);
    expect(world.can(creator, 'schema.manage', staff)).toBe(false);
    expect(may(signedIn(creator), 'schema.manage', staff)).toBe(true);
    expect(may(signedIn(creator), 'access.manage', staff)).toBe(false);
    expect(may(signedIn(world.user()), 'schema.manage', staff)).toBe(false);
  });
  it('follow the lowest level as always', () => {
    const { world, staff, creator, may } = setUp();
    world.grant(creator, staff, 'viewer');
    world.trash('table', staff.id);
    expect(may(signedIn(creator), 'schema.manage', staff)).toBe(false);
  });
  it('end with the account', () => {
    const { world, staff, creator, may } = setUp();
    world.trash('table', staff.id);
    world.setStatus(creator, 'suspended');
    expect(may(signedIn(creator), 'schema.manage', staff)).toBe(false);
  });
  it('are cut for tokens: their bases, reading, and what no token may do', () => {
    const { world, ws, app, staff, may } = setUp();
    const owner = world.user();
    world.grant(owner, ws, 'owner');
    world.trash('table', staff.id);
    expect(may(world.token(owner, [app.id], true), 'schema.manage', staff)).toBe(true);
    expect(may(world.token(owner, [app.id], true), 'access.manage', staff)).toBe(false);
    expect(may(world.token(owner, [app.id], false), 'schema.manage', staff)).toBe(false);
    expect(may(world.token(owner, [world.base(ws).id], true), 'schema.manage', staff)).toBe(false);
  });
  it('are only for reading while viewing as someone else, and nothing for a form link', () => {
    const { world, app, staff, creator, may } = setUp();
    const admin = world.user();
    world.grant(admin, app, 'owner');
    world.trash('table', staff.id);
    const actor = viewAs(admin, creator, app.id);
    expect([may(actor, 'schema.manage', staff), may(actor, 'record.read', staff)]).toEqual([false, true]);
    world.trash('base', app.id);
    expect(may(actor, 'record.read', staff)).toBe(false);
    const link: Actor = { kind: 'formLink', formLinkId: newId('formLink'), formId: newId('view') };
    expect(may(link, 'record.read', staff)).toBe(false);
  });
  it('do not exist for something that does not exist, or for the installation', () => {
    const { world, app, creator, may } = setUp();
    world.permit(creator, null, 'users.manage');
    expect(may(signedIn(creator), 'record.read', { level: 'table', id: newId('table') })).toBe(false);
    expect(may(signedIn(creator), 'users.manage', app)).toBe(false);
  });
});
