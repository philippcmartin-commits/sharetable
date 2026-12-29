import { describe, expect, it } from 'vitest';
import { INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS, newId, routeList } from '@toastable/shared';
import type { Actor, Door, Id } from '@toastable/shared';
import { byRole, createWorld, everyone, is, listPage, smallOffice, source } from './world.ts';
import { pageLinks } from '../data/pageLinks.ts';

const through = (pageId: Id<'page'>, more: { draft?: boolean; item?: number } = {}): Door => ({ via: 'page', pageId, draft: false, ...more });
const all = [...SCOPED_PERMISSIONS, ...INSTALLATION_PERMISSIONS];

/** A page with everything switched on, and a link to it by somebody who owns the workspace. */
function setUp(more: Partial<Parameters<typeof listPage>[1]> = {}) {
  const world = createWorld();
  const office = smallOffice(world);
  const { staff, name, salary, portal, ws } = office;
  const owner = world.user();
  world.grant(owner, ws, 'owner');
  const page = world.page(portal, listPage(staff.id, { allow: true, fields: [{ fieldId: name, editable: true }, { fieldId: salary }], ...more }));
  const link = pageLinks(world.db);
  const viewLinkId = link(portal.id, owner, [{ pageId: page }]);
  const actor = (changes: Partial<Extract<Actor, { kind: 'viewLink' }>> = {}): Actor => ({ kind: 'viewLink', viewLinkId, interfaceId: portal.id, pageIds: [page], from: 'x', ...changes });
  const table = (door: Door, tableId = staff.id, who = actor()) => world.service.table(who, door, tableId);
  return { world, ...office, owner, page, link, viewLinkId, actor, table };
}
const CLOSED = { permissions: new Set(), fields: new Map(), recordFilters: [] };

describe('a stranger with a link', () => {
  it('reads what the page shows and changes nothing, whatever the page allows people', () => {
    const { table, page, staff, name, salary, world, actor } = setUp();
    expect(table(through(page))).toEqual({
      tableId: staff.id, permissions: new Set(['record.read']), fields: new Map([[name, 'readOnly'], [salary, 'readOnly']]),
      doorFields: new Set(), recordFilters: null, doorFilter: null, doorSort: [], linkChoices: new Map(), withoutComments: true,
    });
    expect(world.service.createGate(actor(), through(page), 'app')).toMatchObject({ readOnly: true, userId: null, usersInMyGroups: new Set() });
  });
  it('has no permission anywhere else, on no level and not on the server', () => {
    const { world, ws, app, staff, portal, actor } = setUp();
    const granted = [ws, app, staff, portal, null].flatMap((scope) => all.filter((permission) => world.can(actor(), permission, scope)).map((permission) => [scope?.level, permission]));
    expect(granted).toEqual([['interface', 'record.read']]);
    const other = world.interfaceIn(app);
    expect(all.filter((permission) => world.can(actor(), permission, other))).toEqual([]);
    for (const scope of [ws, app, staff, portal]) expect(world.service.canGrant(actor(), scope)).toBe(false);
  });
  it('would pass the guard of no route, except for looking at the interface itself', () => {
    const { world, ws, app, staff, portal, actor } = setUp();
    const scopes = { workspaceId: ws, baseId: app, tableId: staff, interfaceId: portal, installation: null } as Record<string, Parameters<typeof world.can>[2]>;
    const passed = routeList.filter(({ guard }) => {
      if (guard.kind !== 'permission') return false;
      const scope = guard.scope in scopes ? scopes[guard.scope] ?? null : app;
      return guard.permissions.every((permission) => world.can(actor(), permission, scope)) || (guard.or !== undefined && world.can(actor(), guard.or, scope));
    }).map(({ name }) => name);
    // None of them can be reached: no request ever becomes this actor. See test/everyRoute/viewLinks.test.ts.
    for (const name of passed) expect(routeList.find((route) => route.name === name)?.guard).toMatchObject({ scope: 'interfaceId', permissions: ['record.read'] });
  });
  it('gets nothing through the base, a draft, another page, another table or a form', () => {
    const { world, app, staff, name, portal, page, table, actor, link, owner } = setUp();
    const config = listPage(staff.id, { fields: [{ fieldId: name }] });
    const [beside, unpublished] = [world.page(portal, config), world.page(portal, null, config)];
    const form = world.page(portal, { type: 'form', tableId: staff.id, title: '', intro: '', thanks: '', fields: [{ fieldId: name, required: false, showIf: null, linkChoices: null }] });
    expect(table({ via: 'base' })).toMatchObject(CLOSED);
    expect(table(through(page, { draft: true }))).toMatchObject(CLOSED);
    expect(table(through(beside))).toMatchObject(CLOSED);
    expect(table(through(page), world.table(app).id)).toMatchObject(CLOSED);
    // Neither the actor nor what is stored is enough alone.
    expect(table(through(beside), staff.id, actor({ pageIds: [page, beside] }))).toMatchObject(CLOSED);
    expect(table(through(page), staff.id, actor({ pageIds: [] }))).toMatchObject(CLOSED);
    const wide = link(portal.id, owner, [{ pageId: unpublished }, { pageId: form }]);
    for (const pageId of [unpublished, form]) expect(table(through(pageId), staff.id, actor({ viewLinkId: wide, pageIds: [unpublished, form] }))).toMatchObject(CLOSED);
  });
  it('gets an extension only where the link says so', () => {
    const { world, staff, name, portal, link, owner, actor, table } = setUp();
    const page = world.page(portal, { type: 'extension', extensionId: newId('extension'), version: 1, settings: {}, sources: [{ key: 'things', source: source(staff.id, { fields: [{ fieldId: name }] }), fields: { name: [name] } }] });
    const [without, withIt] = [link(portal.id, owner, [{ pageId: page }]), link(portal.id, owner, [{ pageId: page, extension: true }])];
    expect(table(through(page, { item: 0 }), staff.id, actor({ viewLinkId: without, pageIds: [page] }))).toMatchObject(CLOSED);
    expect(table(through(page, { item: 0 }), staff.id, actor({ viewLinkId: withIt, pageIds: [page] })).permissions).toEqual(new Set(['record.read']));
  });
  it('is bound by the rules for everyone, although whoever made the link is not', () => {
    const { world, staff, name, salary, page, table } = setUp();
    world.fieldRule(everyone, salary, 'hidden');
    world.recordRule(everyone, staff, is(name, 'Ada'));
    const seen = table(through(page));
    expect([seen.fields.get(salary) ?? 'hidden', seen.recordFilters]).toEqual(['hidden', [is(name, 'Ada')]]);
  });
  it('gets nothing from rules and grants for others', () => {
    const { world, staff, name, owner, page, table } = setUp();
    world.recordRule(everyone, staff, 'none');
    world.recordRule(owner, staff, 'all');
    world.recordRule(byRole('viewer'), staff, is(name, 'x'));
    expect(table(through(page)).recordFilters).toEqual([]);
  });
  it('has nothing any more once the link is off, gone or of another interface, or the page is in the trash', () => {
    const { world, app, staff, page, viewLinkId, table, actor } = setUp();
    expect(table(through(page), staff.id, actor({ viewLinkId: newId('viewLink') }))).toMatchObject(CLOSED);
    expect(table(through(page), staff.id, actor({ interfaceId: world.interfaceIn(app).id }))).toMatchObject(CLOSED);
    world.run('UPDATE view_links SET is_on = 0 WHERE id = ?', viewLinkId);
    expect(table(through(page))).toMatchObject(CLOSED);
    world.run('UPDATE view_links SET is_on = 1 WHERE id = ?', viewLinkId);
    expect(table(through(page)).permissions.size).toBe(1);
    world.trash('page', page);
    expect(table(through(page))).toMatchObject(CLOSED);
  });
});

describe('a stranger with a link that may change something', () => {
  /** The page allows everything. What the link allows is up to `rights`, and both switches of the installation are on. */
  const changing = (rights: { change?: boolean; remove?: boolean } = { change: true, remove: true }, more: Parameters<typeof setUp>[0] = {}) => {
    const s = setUp(more);
    s.world.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('viewLinks', 'true'), ('viewLinksMayChange', 'true')");
    s.world.run('UPDATE view_links SET may_change = ?, may_delete = ?', Number(rights.change ?? false), Number(rights.remove ?? false));
    return s;
  };
  it('may do what the page allows, cut by both switches of the link', () => {
    for (const [rights, allowed] of [
      [{}, []], [{ change: true }, ['record.create', 'record.update']], [{ change: true, remove: true }, ['record.create', 'record.update', 'record.delete']],
    ] as const) {
      const { table, page, name, salary, world, actor } = changing(rights);
      const seen = table(through(page));
      expect(seen.permissions).toEqual(new Set(['record.read', ...allowed]));
      expect([seen.fields.get(name), seen.fields.get(salary)]).toEqual([allowed.length > 0 ? 'editable' : 'readOnly', 'readOnly']);
      expect(world.service.createGate(actor(), through(page), 'app')).toMatchObject({ readOnly: allowed.length === 0, userId: null, cause: { userId: null, via: 'link', byStranger: true } });
    }
    const { table, page } = changing(undefined, { allow: false });
    expect(table(through(page)).permissions).toEqual(new Set(['record.read', 'record.update']));
  });
  it('may nothing of it while the installation has it off', () => {
    const { table, page, world } = changing();
    for (const wrong of ["UPDATE settings SET value = 'false' WHERE key = 'viewLinksMayChange'", "DELETE FROM settings WHERE key = 'viewLinksMayChange'"]) {
      world.run(wrong);
      expect(table(through(page)).permissions).toEqual(new Set(['record.read']));
    }
  });
  it('has no permission outside the page, on no level and not on the server', () => {
    const { world, ws, app, staff, portal, actor } = changing();
    const granted = [ws, app, staff, portal, null].flatMap((scope) => all.filter((permission) => world.can(actor(), permission, scope)).map((permission) => [scope?.level, permission]));
    expect(granted).toEqual([['interface', 'record.read'], ['interface', 'record.create'], ['interface', 'record.update'], ['interface', 'record.delete']].filter(([, permission]) => all.includes(permission as never)));
  });
  it('is bound by a rule for everyone that lets nobody write', () => {
    const { world, name, page, table } = changing();
    world.fieldRule(everyone, name, 'readOnly');
    expect(table(through(page)).fields.get(name)).toBe('readOnly');
  });
  it('never writes into people, whatever the page says', () => {
    const { world, staff, boss: person, portal, owner, link, table, actor } = changing();
    const page = world.page(portal, listPage(staff.id, { allow: true, fields: [{ fieldId: person, editable: true }] }));
    const viewLinkId = link(portal.id, owner, [{ pageId: page }]);
    world.run('UPDATE view_links SET may_change = 1');
    expect(table(through(page), staff.id, actor({ viewLinkId, pageIds: [page] })).fields.get(person)).toBe('readOnly');
  });
});
