import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor, Door, Id } from '@sharetable/shared';
import { byRole, createWorld, everyone, is, listPage, signedIn, smallOffice, source, viewAs } from './world.ts';

const through = (pageId: Id<'page'>, more: { draft?: boolean; item?: number } = {}): Door => ({ via: 'page', pageId, draft: false, ...more });

function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const client = world.user();
  world.grant(client, office.portal, 'editor');
  const table = (door: Door, tableId = office.staff.id, actor: Actor = signedIn(client)) => world.service.table(actor, door, tableId);
  return { world, ...office, client, table };
}

describe('the page door', () => {
  it('opens exactly the table, filter, fields and actions of the published page', () => {
    const { world, app, staff, name, salary, boss, portal, table } = setUp();
    const filter = is(salary, 5);
    const page = world.page(portal, listPage(staff.id, { filter, fields: [{ fieldId: name, editable: true }, { fieldId: salary }] }));
    expect(table(through(page))).toEqual({
      tableId: staff.id, permissions: new Set(['record.read', 'record.update']), fields: new Map([[name, 'editable'], [salary, 'readOnly']]),
      doorFields: new Set(), recordFilters: null, doorFilter: filter, doorSort: [], linkChoices: new Map(), withoutComments: true,
    });
    expect(table(through(page)).fields.has(boss)).toBe(false);
    expect(table(through(page), world.table(app).id)).toMatchObject({ permissions: new Set(), fields: new Map(), recordFilters: [] });
  });
  it('has the order of the page, without a field that a rule hides from this person, and none for several parts at once', () => {
    const { world, staff, name, salary, boss, client, portal, table } = setUp();
    const by = (...ids: Id<'field'>[]) => ids.map((fieldId) => ({ fieldId, direction: 'desc' as const }));
    const sorted = { ...source(staff.id, { fields: [{ fieldId: name }, { fieldId: salary, shown: false }, { fieldId: boss }] }), sort: by(salary, boss, name) };
    const page = world.page(portal, { ...listPage(staff.id, { fields: [] }), source: sorted });
    expect(table(through(page)).doorSort).toEqual(by(salary, boss, name));
    world.fieldRule(client, boss, 'hidden');
    expect(table(through(page)).doorSort).toEqual(by(salary, name));
    const measure = { how: 'count', fieldId: null };
    const item = { kind: 'number', title: '', width: 2, height: 'low', source: sorted, measure };
    const dashboard = world.page(portal, { type: 'dashboard', items: [item, item] });
    expect([table(through(dashboard, { item: 1 })).doorSort, table(through(dashboard)).doorSort]).toEqual([by(salary, name), []]);
  });
  it('gives the actions of the page only as far as the role on the interface allows', () => {
    const { world, staff, name, portal, table } = setUp();
    const page = world.page(portal, listPage(staff.id, { allow: true, fields: [{ fieldId: name, editable: true }] }));
    expect(table(through(page)).permissions).toEqual(new Set(['record.read', 'record.create', 'record.update', 'record.delete', 'comment.create']));
    const viewer = world.user();
    world.grant(viewer, portal, 'viewer');
    const seen = table(through(page), staff.id, signedIn(viewer));
    expect([seen.permissions, seen.fields.get(name)]).toEqual([new Set(['record.read']), 'readOnly']);
  });
  it('someone with interface access only gets nothing from the base table by ID', () => {
    const { world, app, staff, name, portal, client, table } = setUp();
    world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }] }));
    expect(table({ via: 'base' })).toMatchObject({ permissions: new Set(), fields: new Map(), recordFilters: [] });
    expect([world.can(client, 'record.read', staff), world.can(client, 'record.read', app), world.can(client, 'record.read', portal)]).toEqual([false, false, true]);
  });
  it('someone without a role on the interface gets nothing, whatever they have on the table', () => {
    const { world, staff, name, portal, table } = setUp();
    const page = world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }] }));
    const user = world.user();
    world.grant(user, staff, 'owner');
    expect(table(through(page), staff.id, signedIn(user)).recordFilters).toEqual([]);
  });
  it('drafts need interface.edit, and an unpublished page has nothing to show', () => {
    const { world, app, staff, name, salary, portal, table } = setUp();
    const page = world.page(portal, null, listPage(staff.id, { fields: [{ fieldId: name }, { fieldId: salary }] }));
    const builder = world.user();
    world.grant(builder, portal, 'creator');
    world.grant(builder, app, 'viewer');
    expect(table(through(page)).fields.size).toBe(0);
    expect(table(through(page, { draft: true })).fields.size).toBe(0);
    expect(table(through(page), staff.id, signedIn(builder)).fields.size).toBe(0);
    expect(table(through(page, { draft: true }), staff.id, signedIn(builder)).fields.size).toBe(2);
    const admin = world.user();
    world.grant(admin, app, 'owner');
    expect(table(through(page, { draft: true }), staff.id, viewAs(admin, builder, app.id)).fields.size).toBe(0);
  });
  it.each(['page', 'interface', 'table', 'base'] as const)('nothing when the %s is in the trash', (kind) => {
    const { world, app, staff, name, portal, table } = setUp();
    const page = world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }] }));
    expect(table(through(page)).fields.size).toBe(1);
    world.trash(kind, { page, interface: portal.id, table: staff.id, base: app.id }[kind]);
    expect(table(through(page)).fields.size).toBe(0);
  });
  it('a page that is missing, broken or names a table of another base opens nothing', () => {
    const { world, ws, portal, table } = setUp();
    const foreign = world.table(world.base(ws));
    const page = world.page(portal, listPage(foreign.id, { fields: [{ fieldId: world.field(foreign) }] }));
    expect(table(through(page), foreign.id).fields.size).toBe(0);
    expect(table(through(world.page(portal, { type: 'list' }))).fields.size).toBe(0);
    expect(table(through(newId('page'))).fields.size).toBe(0);
  });
});

describe('rules on top of a page', () => {
  it('field and record rules apply, and the role on the interface counts as the role', () => {
    const { world, staff, name, salary, boss, portal, client, table } = setUp();
    const page = world.page(portal, listPage(staff.id, { filter: is(name, 'x'), fields: [{ fieldId: name, editable: true }, { fieldId: salary, editable: true }] }));
    world.grant(client, staff, 'viewer');
    world.fieldRule(byRole('editor'), salary, 'hidden');
    world.fieldRule(byRole('viewer'), name, 'hidden');
    const own = is(boss, { actor: 'currentUser' });
    world.recordRule(client, staff, own);
    expect(table(through(page))).toMatchObject({ fields: new Map([[name, 'editable'], [salary, 'hidden']]), doorFields: new Set(), recordFilters: [own], doorFilter: is(name, 'x') });
  });
  it('a field that is not shown is hidden as a value, and only the page itself may use it', () => {
    const { world, staff, name, salary, portal, table } = setUp();
    world.fieldRule(everyone, salary, 'hidden');
    const config = listPage(staff.id, { filter: is(salary, 1), fields: [{ fieldId: name }, { fieldId: salary, shown: false }] });
    const page = world.page(portal, config);
    expect(table(through(page))).toMatchObject({ fields: new Map([[name, 'readOnly'], [salary, 'hidden']]), doorFields: new Set([salary]) });
    const builder = world.user();
    world.grant(builder, portal, 'creator');
    world.grant(builder, staff, 'viewer');
    expect(table(through(page, { draft: true }), staff.id, signedIn(builder)).fields.get(name)).toBe('readOnly');
    expect(table(through(page, { draft: true }), staff.id, signedIn(builder)).doorFields).toEqual(new Set());
  });
});

describe('a draft', () => {
  function drafted() {
    const office = setUp();
    const { world, staff, name, salary, portal } = office;
    const builder = world.user();
    world.grant(builder, portal, 'creator');
    const config = listPage(staff.id, { filter: is(name, 'x'), fields: [{ fieldId: name, editable: true }, { fieldId: salary }] });
    const page = world.page(portal, config);
    const seen = (draft = true) => office.table(through(page, { draft }), staff.id, signedIn(builder));
    return { ...office, builder, seen };
  }
  it('opens nothing of a table that the person cannot read through the base', () => {
    const { world, staff, builder, seen } = drafted();
    expect(seen()).toMatchObject({ permissions: new Set(), fields: new Map(), recordFilters: [] });
    expect(seen(false).fields.size).toBe(2);
    world.grant(builder, staff, 'viewer');
    expect(seen().fields.size).toBe(2);
  });
  it('lets nobody write more than they may in the base', () => {
    const { world, staff, name, portal, builder, table } = drafted();
    const page = world.page(portal, listPage(staff.id, { allow: true, fields: [{ fieldId: name, editable: true }] }));
    const seen = (draft: boolean) => { const { permissions, fields } = table(through(page, { draft }), staff.id, signedIn(builder)); return [[...permissions].sort(), fields.get(name)]; };
    const all = ['comment.create', 'record.create', 'record.delete', 'record.read', 'record.update'];
    const grant = world.grant(builder, staff, 'viewer');
    expect([seen(true), seen(false)]).toEqual([[['record.read'], 'readOnly'], [all, 'editable']]);
    world.run("UPDATE role_grants SET role = 'commenter' WHERE id = ?", grant);
    expect(seen(true)).toEqual([['comment.create', 'record.read'], 'readOnly']);
    world.run("UPDATE role_grants SET role = 'editor' WHERE id = ?", grant);
    expect(seen(true)).toEqual([all, 'editable']);
    world.fieldRule(byRole('editor'), name, 'readOnly');
    expect(seen(true)).toEqual([all.filter((one) => one !== 'record.update'), 'readOnly']);
  });
  it('opens only fields and records that are open on both ways', () => {
    const { world, staff, name, salary, boss, builder, seen } = drafted();
    world.grant(builder, staff, 'viewer');
    const [shared, there, here] = [is(boss, 'usrA'), is(boss, 'usrB'), is(boss, 'usrC')];
    world.fieldRule(byRole('viewer'), salary, 'hidden');
    world.recordRule(builder, staff, shared);
    world.recordRule(byRole('viewer'), staff, there);
    expect(seen()).toMatchObject({ fields: new Map([[name, 'readOnly'], [salary, 'hidden']]), recordFilters: [shared], doorFilter: is(name, 'x') });
    world.recordRule(byRole('creator'), staff, here);
    expect(seen().recordFilters).toEqual([shared, { match: 'all', items: [here, there] }]);
    expect(seen(false)).toMatchObject({ fields: new Map([[name, 'editable'], [salary, 'readOnly']]) });
    world.run('DELETE FROM record_rules');
    world.recordRule(byRole('viewer'), staff, there);
    expect([seen().recordFilters, seen(false).recordFilters]).toEqual([[there], null]);
  });
});

describe('a dashboard with several items on one table', () => {
  function dashboard() {
    const office = setUp();
    const { world, staff, name, salary, boss, portal } = office;
    const item = (input: Parameters<typeof source>[1]) => ({ kind: 'number', title: '', width: 3, height: 'low', source: source(staff.id, input), measure: { how: 'count', fieldId: null } });
    const [one, two] = [is(boss, 'usrA'), is(name, 'B')];
    const page = world.page(portal, {
      type: 'dashboard', items: [
        item({ filter: one, fields: [{ fieldId: boss }, { fieldId: salary }, { fieldId: name }] }),
        item({ filter: two, fields: [{ fieldId: name, shown: false }, { fieldId: boss }] }),
      ],
    });
    return { ...office, page, one, two };
  }
  it('opens one item exactly', () => {
    const { table, page, name, salary, boss, one, two } = dashboard();
    expect(table(through(page, { item: 0 }))).toMatchObject({ doorFilter: one, fields: new Map([[boss, 'readOnly'], [salary, 'readOnly'], [name, 'readOnly']]) });
    expect(table(through(page, { item: 1 }))).toMatchObject({ doorFilter: two, fields: new Map([[boss, 'readOnly'], [name, 'hidden']]), doorFields: new Set([name]) });
    for (const item of [2, -1, 0.5]) expect(table(through(page, { item })).recordFilters).toEqual([]);
  });
  it('without the item only what all of them allow, with all filters', () => {
    const { table, page, name, salary, boss, one, two } = dashboard();
    const seen = table(through(page));
    expect(seen).toMatchObject({ doorFilter: { match: 'all', items: [one, two] }, doorFields: new Set([name]) });
    expect([seen.fields.get(boss), seen.fields.get(name), seen.fields.has(salary)]).toEqual(['readOnly', 'hidden', false]);
  });
});

describe('a form page', () => {
  it('takes a new record and shows no existing one', () => {
    const { world, staff, name, salary, portal, table } = setUp();
    world.fieldRule(everyone, salary, 'hidden');
    const field = (fieldId: Id<'field'>) => ({ fieldId, required: false, help: '', showIf: null, linkChoices: null });
    const page = world.page(portal, { type: 'form', tableId: staff.id, title: '', intro: '', thanks: '', fields: [field(name), field(salary)] });
    expect(table(through(page))).toMatchObject({ permissions: new Set(['record.create']), recordFilters: [], fields: new Map([[name, 'editable'], [salary, 'hidden']]) });
  });
});

describe('linked records', () => {
  function linked() {
    const office = setUp();
    const { world, app, staff } = office;
    const projects = world.table(app);
    const title = world.field(projects);
    world.setPrimary(projects, title);
    const link = world.field(staff, 'link', { tableId: projects.id, reverseFieldId: null, side: 'from', single: false });
    const gate = (actor: Actor, door: Door) => world.service.createGate(actor, door, 'app');
    return { ...office, projects, title, link, gate };
  }
  it('base door: only records the person can see, the name only if the primary field is readable', () => {
    const { world, app, staff, projects, title, gate } = linked();
    const user = world.user();
    world.grant(user, staff, 'editor');
    expect(gate(signedIn(user), { via: 'base' }).asLinks(projects.id)).toBeNull();
    world.grant(user, app, 'editor');
    expect(gate(signedIn(user), { via: 'base' }).asLinks(projects.id)).toEqual({ recordFilters: null, nameReadable: true });
    world.fieldRule(everyone, title, 'hidden');
    world.recordRule(everyone, projects, is(title, 'a'));
    expect(gate(signedIn(user), { via: 'base' }).asLinks(projects.id)).toEqual({ recordFilters: [is(title, 'a')], nameReadable: false });
  });
  it('page door: names are shown without a role on the linked table, unless rules apply', () => {
    const { world, staff, portal, projects, title, link, client, gate } = linked();
    const door = through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: link }] })));
    const seen = () => gate(signedIn(client), door).asLinks(projects.id);
    expect(seen()).toEqual({ recordFilters: null, nameReadable: true });
    expect(gate(signedIn(client), door).table(projects.id).fields.size).toBe(0);
    world.recordRule(client, projects, 'none');
    expect(seen()).toEqual({ recordFilters: [], nameReadable: true });
    world.fieldRule(everyone, title, 'hidden');
    expect(seen()).toEqual({ recordFilters: [], nameReadable: false });
  });
  it('page door: a draft shows names only as far as the base does', () => {
    const { world, staff, portal, projects, title, link, gate } = linked();
    const door = through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: link }] })), { draft: true });
    const builder = world.user();
    world.grant(builder, portal, 'creator');
    world.grant(builder, staff, 'viewer');
    const seen = () => gate(signedIn(builder), door).asLinks(projects.id);
    expect(seen()).toBeNull();
    world.grant(builder, projects, 'viewer');
    expect(seen()).toEqual({ recordFilters: null, nameReadable: true });
    world.recordRule(byRole('viewer'), projects, is(title, 'a'));
    world.fieldRule(byRole('viewer'), title, 'hidden');
    expect(seen()).toEqual({ recordFilters: [is(title, 'a')], nameReadable: false });
  });
  it('page door: only tables that a link or lookup field of the page leads to', () => {
    const { world, app, staff, name, portal, projects, link, client, gate } = linked();
    const cities = world.table(app);
    const toCity = world.field(projects, 'link', { tableId: cities.id, reverseFieldId: null, side: 'from', single: true });
    const lookup = world.field(staff, 'lookup', { linkFieldId: link, targetFieldId: toCity, filter: null });
    const plain = through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }] })));
    expect(gate(signedIn(client), plain).asLinks(projects.id)).toBeNull();
    const far = gate(signedIn(client), through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: lookup }] }))));
    expect([far.asLinks(projects.id) === null, far.asLinks(cities.id) === null, far.asLinks(staff.id) === null]).toEqual([false, false, true]);
    const stranger = gate(signedIn(world.user()), through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: link }] }))));
    expect(stranger.asLinks(projects.id)).toBeNull();
    world.trash('table', projects.id);
    expect(gate(signedIn(client), through(world.page(portal, listPage(staff.id, { fields: [{ fieldId: link }] })))).asLinks(projects.id)).toBeNull();
  });
});
