import { newId } from '@sharetable/shared';
import type { Door, FieldAccess, Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { updateRecords } from '../../src/data/records/write.ts';
import { code, office } from '../structure/office.ts';
import { byRole, createWorld, everyone, listPage, signedIn } from './world.ts';

/** Tasks linked to clients, seen from both sides. */
function setUp() {
  const world = createWorld();
  const app = world.base(world.workspace());
  const [tasks, clients] = [world.table(app), world.table(app)];
  const [client, back] = [newId('field'), newId('field')];
  const link = (id: Id<'field'>, own: Id<'table'>, tableId: Id<'table'>, reverseFieldId: Id<'field'>, side: string) =>
    world.run("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, 'link', ?, 1, 't')", id, own, id, JSON.stringify({ tableId, reverseFieldId, side, single: false }));
  link(client, tasks.id, clients.id, back, 'from');
  link(back, clients.id, tasks.id, client, 'to');
  const user = world.user();
  const sides = (door: Door = { via: 'base' }): (FieldAccess | undefined)[] => {
    const gate = world.service.createGate(signedIn(user), door, 'app');
    return [gate.table(tasks.id).fields.get(client), gate.table(clients.id).fields.get(back)];
  };
  return { world, app, tasks, clients, client, back, user, sides };
}

describe('a field rule on one side of a link', () => {
  it.each<[FieldAccess, FieldAccess]>([['hidden', 'readOnly'], ['readOnly', 'readOnly'], ['editable', 'editable']])('%s there means %s here, from both sides', (rule, here) => {
    const { world, app, client, back, user, sides } = setUp();
    world.grant(user, app, 'editor');
    const id = world.fieldRule(everyone, back, rule);
    expect(sides()).toEqual([here, rule]);
    world.run('DELETE FROM field_rules WHERE id = ?', id);
    world.fieldRule(everyone, client, rule);
    expect(sides()).toEqual([rule, here]);
  });
  it('does not count when a more open rule applies as well, or for someone who manages access there', () => {
    const { world, app, clients, back, user, sides } = setUp();
    world.grant(user, app, 'editor');
    world.fieldRule(everyone, back, 'hidden');
    const open = world.fieldRule(world.group(user), back, 'editable');
    expect(sides()).toEqual(['editable', 'editable']);
    world.run('DELETE FROM field_rules WHERE id = ?', open);
    expect(sides()).toEqual(['readOnly', 'hidden']);
    world.grant(user, clients, 'owner');
    expect(sides()).toEqual(['editable', 'editable']);
  });
  it('is measured with the role on the other table, and that role alone closes nothing', () => {
    const { world, app, clients, back, user, sides } = setUp();
    world.grant(user, app, 'editor');
    world.grant(user, clients, 'viewer');
    expect(sides()).toEqual(['editable', 'readOnly']);
    world.fieldRule(byRole('editor'), back, 'hidden');
    expect(sides()).toEqual(['editable', 'readOnly']);
    world.fieldRule(byRole('viewer'), back, 'readOnly');
    expect(sides()).toEqual(['readOnly', 'readOnly']);
  });
  it('also counts for someone without any role on the other table', () => {
    const { world, tasks, back, user, sides } = setUp();
    world.grant(user, tasks, 'editor');
    expect(sides()).toEqual(['editable', undefined]);
    world.fieldRule(everyone, back, 'hidden');
    expect(sides()).toEqual(['readOnly', undefined]);
  });
  it('is gone while the other side is in the trash', () => {
    const { world, app, back, user, sides } = setUp();
    world.grant(user, app, 'editor');
    world.fieldRule(everyone, back, 'hidden');
    world.trash('field', back);
    expect(sides()[0]).toBe('editable');
  });
  it('counts through a page, with the role on the interface', () => {
    const { world, app, tasks, client, back, user, sides } = setUp();
    const portal = world.interfaceIn(app);
    world.grant(user, portal, 'editor');
    const door: Door = { via: 'page', pageId: world.page(portal, listPage(tasks.id, { fields: [{ fieldId: client, editable: true }] })), draft: false };
    const gate = () => world.service.createGate(signedIn(user), door, 'app').table(tasks.id);
    expect(sides(door)[0]).toBe('editable');
    world.fieldRule(byRole('viewer'), back, 'hidden');
    expect(sides(door)[0]).toBe('editable');
    world.fieldRule(byRole('editor'), back, 'readOnly');
    expect(sides(door)[0]).toBe('readOnly');
    expect(gate().permissions.has('record.update')).toBe(false);
  });
});

it('a link can neither be changed from the open side, nor does the app offer it', () => {
  const o = office();
  const [acme, site] = [o.add(o.clients, { [o.name]: 'Acme' }), o.add(o.projects, { [o.title]: 'Site' })];
  const link = (who: Id<'user'>) => updateRecords(o.store, o.as(who).gate, { tableId: o.projects, records: [{ id: site, fields: { [o.client]: [acme] } }] });
  o.fieldRule(o.editor, o.back, 'readOnly');
  expect(o.fieldFor(o.editor, o.projects, o.client)?.access).toBe('readOnly');
  expect(code(() => link(o.editor))).toBe('notAllowed');
  expect(o.cell(o.clients, acme, o.back)).toBeNull();
  expect(code(() => link(o.creator))).toBe('done');
  expect(o.cell(o.clients, acme, o.back)).toEqual([site]);
});
