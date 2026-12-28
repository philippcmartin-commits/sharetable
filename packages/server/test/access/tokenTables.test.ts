import { describe, expect, it } from 'vitest';
import { SCOPED_PERMISSIONS, TOKEN_RIGHTS, newId } from '@sharetable/shared';
import type { Actor, ChosenTable, Id, Permission, TokenRight } from '@sharetable/shared';
import { createAccessService } from '../../src/access/service.ts';
import { createWorld, everyone, is, signedIn, smallOffice, viewAs } from './world.ts';

/** An Owner with a base of two tables that are linked, and a second base. */
function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const rooms = world.table(office.app);
  const other = world.base(office.ws);
  const [desk, link, files] = [world.field(rooms), world.field(rooms, 'link', { tableId: office.staff.id, reverseFieldId: null, single: false }), world.field(rooms, 'attachment')];
  const user = world.user();
  world.grant(user, office.ws, 'owner');
  const tokenFor = (rights: readonly TokenRight[], baseIds: Id<'base'>[] = [], tableId = rooms.id) => world.token(user, baseIds, false, [{ tableId, rights: [...rights] }]);
  const tableOf = (actor: Actor, id = rooms.id) => world.service.createGate(actor, { via: 'base' }, 'api').table(id);
  return { world, ...office, rooms, other, desk, link, files, user, tokenFor, tableOf };
}
const EACH: readonly (readonly [TokenRight[], Permission[]])[] = [
  [['read'], ['record.read', 'export']],
  [['read', 'create'], ['record.read', 'record.create', 'export']],
  [['read', 'change'], ['record.read', 'record.update', 'export']],
  [['read', 'delete'], ['record.read', 'record.delete', 'export']],
  [['read', 'comments'], ['record.read', 'comment.create', 'export']],
  [['read', 'files'], ['record.read', 'export']],
  [['read', 'structure'], ['record.read', 'view.personal', 'view.manage', 'schema.manage', 'export']],
  [['create'], ['record.create']],
];

describe('a token for chosen tables', () => {
  it.each(EACH)('with %j has exactly these permissions there', (rights, permissions) => {
    const { world, rooms, tokenFor } = setUp();
    const token = tokenFor(rights);
    expect(SCOPED_PERMISSIONS.filter((permission) => world.can(token, permission, rooms))).toEqual(permissions);
  });
  it('has nothing beside it: no other table, not the base, the workspace, an interface or another base', () => {
    const { world, ws, app, staff, other, rooms, tokenFor, tableOf } = setUp();
    const token = tokenFor(TOKEN_RIGHTS);
    const portal = world.interfaceIn(app);
    for (const scope of [staff, app, ws, portal, other, world.table(other), world.table(app)]) expect(SCOPED_PERMISSIONS.filter((permission) => world.can(token, permission, scope)), scope.level).toEqual([]);
    expect(tableOf(token, staff.id)).toMatchObject({ permissions: new Set(), fields: new Map(), recordFilters: [] });
    expect(world.can(token, 'record.read', rooms)).toBe(true);
  });
  it('never gives more than the person has, and what is taken from them counts at once', () => {
    const { world, app, rooms, desk, files, tableOf } = setUp();
    const viewer = world.user();
    world.grant(viewer, app, 'viewer');
    world.permit(viewer, app, 'token.create');
    const token = world.token(viewer, [], false, [{ tableId: rooms.id, rights: [...TOKEN_RIGHTS] }]);
    expect([...tableOf(token).permissions]).toEqual(['record.read', 'view.personal']);
    expect(tableOf(token).fields.get(desk)).toBe('readOnly');
    world.fieldRule(viewer, files, 'hidden');
    expect(tableOf(token).fields.get(files)).toBe('hidden');
    const own = is(desk, 'A');
    world.recordRule(viewer, rooms, own);
    expect(tableOf(token).recordFilters).toEqual([own]);
    world.grant(viewer, rooms, 'none');
    expect(tableOf(token).permissions.size).toBe(0);
  });
  it('ends with the right to have tokens in this base, and with the account', () => {
    const { world, app, rooms } = setUp();
    const editor = world.user();
    world.grant(editor, app, 'editor');
    const grant = world.permit(editor, app, 'token.create');
    const token = world.token(editor, [], false, [{ tableId: rooms.id, rights: ['read'] }]);
    expect(world.can(token, 'record.read', rooms)).toBe(true);
    world.run('DELETE FROM separate_grants WHERE id = ?', grant);
    expect(world.can(token, 'record.read', rooms)).toBe(false);
    world.permit(editor, app, 'token.create');
    world.setStatus(editor, 'suspended');
    expect(world.can(token, 'record.read', rooms)).toBe(false);
  });
  it('cannot claim more than what is stored, neither a table nor a right, and what is stored later doesn\'t widen a request that is running', () => {
    const { world, app, staff, rooms, tokenFor } = setUp();
    const token = tokenFor(['read']);
    const claim = (tables: ChosenTable[], more: object = {}) => ({ ...token, tables, ...more }) as Actor;
    expect(world.can(claim([{ tableId: staff.id, rights: ['read'] }]), 'record.read', staff)).toBe(false);
    expect(world.can(claim([{ tableId: rooms.id, rights: ['read', 'change'] }]), 'record.update', rooms)).toBe(false);
    expect(world.can(claim([], { baseIds: [app.id], canWrite: true }), 'record.read', rooms)).toBe(false);
    world.run('UPDATE api_token_tables SET rights = \'["read","change"]\'');
    expect(world.can(token, 'record.update', rooms)).toBe(false);
  });
  it('gives nothing if its list is lost, unknown or makes no sense', () => {
    const { world, rooms, tokenFor } = setUp();
    const token = tokenFor(['read', 'change']);
    const { tables: _, ...without } = token;
    expect(world.can(without, 'record.read', rooms)).toBe(false);
    for (const stored of ['["everything"]', '[]', '["change"]']) {
      world.run('UPDATE api_token_tables SET rights = ?', stored);
      expect([world.can(token, 'record.read', rooms), world.can(token, 'record.update', rooms)], stored).toEqual([false, false]);
    }
  });
  it('works beside a whole base, where only the switches for whole bases count', () => {
    const { world, ws, rooms, other, user } = setUp();
    const there = world.table(other);
    const token = world.token(user, [other.id], true, [{ tableId: rooms.id, rights: ['read'] }]);
    expect([world.can(token, 'record.update', there), world.can(token, 'record.update', rooms), world.can(token, 'record.read', rooms), world.can(token, 'record.read', ws)]).toEqual([true, false, true, false]);
    const reads = world.token(user, [other.id], false, [{ tableId: rooms.id, rights: ['read', 'change'] }]);
    expect([world.can(reads, 'record.update', there), world.can(reads, 'record.update', rooms)]).toEqual([false, true]);
  });
  it('does nothing while its table or base is in the trash, and works again afterwards', () => {
    const { world, app, rooms, tokenFor } = setUp();
    const token = tokenFor(TOKEN_RIGHTS);
    for (const [kind, id, table] of [['table', rooms.id, 'tables'], ['base', app.id, 'bases']] as const) {
      world.trash(kind, id);
      expect([world.can(token, 'record.read', rooms), world.service.canInTrash(token, 'schema.manage', rooms)], kind).toEqual([false, false]);
      world.run(`UPDATE ${table} SET deleted_at = NULL WHERE id = ?`, id);
      expect(world.can(token, 'record.read', rooms), kind).toBe(true);
    }
    world.run('DELETE FROM fields WHERE table_id = ?', rooms.id);
    world.run('DELETE FROM tables WHERE id = ?', rooms.id);
    expect(world.count('SELECT count(*) AS n FROM api_token_tables')).toBe(0);
    expect(world.can(token, 'record.read', world.table(app))).toBe(false);
  });
  it('says whether it reads only, by the rights of its tables', () => {
    const { world, tokenFor } = setUp();
    const readOnly = (rights: readonly TokenRight[]) => world.service.createGate(tokenFor(rights), { via: 'base' }, 'api').readOnly;
    expect([readOnly(['read']), readOnly(['read', 'files']), readOnly(['read', 'comments']), readOnly(['create'])]).toEqual([true, true, false, false]);
  });
});

describe('links, comments and files', () => {
  it('a link to a table that isn\'t chosen can\'t be changed, also without another side, and shows nothing', () => {
    const { world, staff, link, user, rooms, tokenFor, tableOf } = setUp();
    const gate = world.service.createGate(tokenFor(TOKEN_RIGHTS), { via: 'base' }, 'api');
    expect(gate.table(rooms.id).fields.get(link)).toBe('readOnly');
    expect(gate.asLinks(staff.id)).toBeNull();
    expect(tableOf(signedIn(user)).fields.get(link)).toBe('editable');
    const both = world.token(user, [], false, [{ tableId: rooms.id, rights: ['read', 'change'] }, { tableId: staff.id, rights: ['read'] }]);
    expect(tableOf(both).fields.get(link)).toBe('editable');
  });
  it('are closed without their right, and files can\'t be changed either', () => {
    const { files, desk, tokenFor, tableOf } = setUp();
    const access = tableOf(tokenFor(['read', 'change']));
    expect([access.withoutComments, access.withoutFiles, access.fields.get(files), access.fields.get(desk)]).toEqual([true, true, 'readOnly', 'editable']);
    const all = tableOf(tokenFor(TOKEN_RIGHTS));
    expect([all.withoutComments, all.withoutFiles, all.fields.get(files)]).toEqual([undefined, undefined, 'editable']);
  });
  it('stay as they are for a token with the whole base, and for people', () => {
    const { world, app, rooms, user, tableOf } = setUp();
    for (const actor of [signedIn(user), world.token(user, [app.id], true)]) expect(tableOf(actor)).not.toHaveProperty('withoutFiles');
    expect(tableOf(world.token(user, [app.id], false), rooms.id)).not.toHaveProperty('withoutComments');
  });
});

describe('a token that only adds', () => {
  it('knows the fields it can fill and nothing else, and reads no record', () => {
    const { world, rooms, desk, link, files, tokenFor, tableOf } = setUp();
    const [sum, closed] = [world.field(rooms, 'formula', { formula: '1', result: 'number' }), world.field(rooms)];
    world.fieldRule(everyone, closed, 'readOnly');
    const access = tableOf(tokenFor(['create']));
    // The Owner isn't bound by the rule, so the field stays.
    expect([...access.fields.keys()].sort()).toEqual([desk, closed].sort());
    expect([[link, files, sum].filter((id) => access.fields.has(id)), access.recordFilters, access.addsOnly, access.permissions]).toEqual([[], [], { recordFilters: null }, new Set(['record.create'])]);
  });
  it('is bound by the rules of its owner', () => {
    const { world, app, rooms, desk, tableOf } = setUp();
    const editor = world.user();
    world.grant(editor, app, 'editor');
    world.permit(editor, app, 'token.create');
    const token = world.token(editor, [], false, [{ tableId: rooms.id, rights: ['create'] }]);
    const own = is(desk, 'A');
    world.recordRule(editor, rooms, own);
    world.fieldRule(editor, desk, 'readOnly');
    expect(tableOf(token)).toMatchObject({ addsOnly: { recordFilters: [own] } });
    expect(tableOf(token).fields.has(desk)).toBe(false);
    world.run("UPDATE role_grants SET role = 'viewer' WHERE principal_id = ?", editor);
    expect(tableOf(token)).toMatchObject({ permissions: new Set(), fields: new Map() });
  });
  it('fills only what a sync takes back, and is told of nothing else', () => {
    const { world, rooms, desk, tokenFor } = setUp();
    const own = world.field(rooms);
    const token = tokenFor(['create']);
    const behindSync = (mayCreate: boolean) => createAccessService({
      store: { ...world.store, syncLimits: () => ({ syncId: newId('sync'), mayCreate, mayDelete: false, mayAddOptions: false, fields: new Map([[desk, false]]) }) }, recordMatches: () => false,
    }).createGate(token, { via: 'base' }, 'api').table(rooms.id);
    expect([[...behindSync(true).fields.keys()], [...behindSync(true).permissions]]).toEqual([[own], ['record.create']]);
    expect(behindSync(false)).toEqual({ tableId: rooms.id, permissions: new Set(), fields: new Map(), recordFilters: [], doorFilter: null });
  });
  it('opens no field that a role with "create" alone keeps closed', () => {
    const { world, app, rooms, tableOf } = setUp();
    const adder = world.user();
    world.grant(adder, app, world.role(50, ['record.create']));
    world.permit(adder, app, 'token.create');
    const access = tableOf(world.token(adder, [], false, [{ tableId: rooms.id, rights: ['create'] }]));
    expect([access.fields.size, access.addsOnly]).toEqual([0, undefined]);
  });
});

it('"view as" is no way to use it, and an unknown combination of actors gives nothing', () => {
  const { world, app, rooms, user, tokenFor } = setUp();
  const token = tokenFor(['read']);
  expect(world.can(viewAs(token.userId, world.user(), app.id), 'record.read', rooms)).toBe(false);
  expect(world.can({ ...token, userId: world.user() }, 'record.read', rooms)).toBe(false);
  expect(world.can(token, 'record.read', rooms)).toBe(true);
  expect(user).toBe(token.userId);
});
