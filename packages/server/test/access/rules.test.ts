import { describe, expect, it } from 'vitest';
import type { Field, Id } from '@sharetable/shared';
import { compileFilter } from '../../src/data/filter/compile.ts';
import { context, record } from '../data/sample.ts';
import { byRole, createWorld, everyone, is, signedIn, smallOffice, viewAs } from './world.ts';

function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const user = world.user();
  const table = (id: Id<'user'> = user) => world.service.table(signedIn(id), { via: 'base' }, office.staff.id);
  return { world, ...office, user, table };
}

describe('field rules', () => {
  it('no rule: editable, as far as the role allows', () => {
    const { world, app, user, name, table } = setUp();
    world.grant(user, app, 'editor');
    expect(table().fields.get(name)).toBe('editable');
    const viewer = world.user();
    world.grant(viewer, app, 'viewer');
    expect(table(viewer).fields.get(name)).toBe('readOnly');
  });
  it('several that apply: the most open one', () => {
    const { world, app, user, salary, table } = setUp();
    world.grant(user, app, 'editor');
    world.fieldRule(everyone, salary, 'hidden');
    expect(table().fields.get(salary)).toBe('hidden');
    world.fieldRule(byRole('editor'), salary, 'readOnly');
    expect(table().fields.get(salary)).toBe('readOnly');
    world.fieldRule(user, salary, 'editable');
    expect(table().fields.get(salary)).toBe('editable');
  });
  it('a rule never gives more than the role', () => {
    const { world, app, user, salary, table } = setUp();
    world.grant(user, app, 'viewer');
    world.fieldRule(user, salary, 'editable');
    expect(table().fields.get(salary)).toBe('readOnly');
    expect(table().permissions.has('record.update')).toBe(false);
  });
  it('a rule for everyone plus opening for one group covers people who come later', () => {
    const { world, app, user, salary, table } = setUp();
    const newcomer = world.user();
    [user, newcomer].forEach((id) => world.grant(id, app, 'editor'));
    world.fieldRule(everyone, salary, 'hidden');
    world.fieldRule(world.group(user), salary, 'editable');
    expect([table().fields.get(salary), table(newcomer).fields.get(salary)]).toEqual(['editable', 'hidden']);
  });
  it('a rule for an empty group applies to nobody', () => {
    const { world, app, user, salary, table } = setUp();
    world.grant(user, app, 'editor');
    world.fieldRule(everyone, salary, 'hidden');
    world.fieldRule(world.group(), salary, 'editable');
    expect(table().fields.get(salary)).toBe('hidden');
  });
  it('a rule for a role counts for the role that decides, not for one that was replaced', () => {
    const { world, ws, staff, user, salary, table } = setUp();
    world.fieldRule(everyone, salary, 'hidden');
    world.fieldRule(byRole('creator'), salary, 'editable');
    world.grant(user, ws, 'creator');
    expect(table().fields.get(salary)).toBe('editable');
    world.grant(user, staff, 'editor');
    expect(table().fields.get(salary)).toBe('hidden');
  });
  it('with two custom roles of one rank, rules for both apply', () => {
    const { world, app, user, salary, name, table } = setUp();
    const [a, b] = [world.role(30, ['record.read']), world.role(30, ['record.read'])];
    world.grant(user, app, a);
    world.grant(world.group(user), app, b);
    for (const id of [salary, name]) world.fieldRule(everyone, id, 'hidden');
    world.fieldRule(byRole(a), salary, 'readOnly');
    world.fieldRule(byRole(b), name, 'readOnly');
    expect([table().fields.get(salary), table().fields.get(name)]).toEqual(['readOnly', 'readOnly']);
  });
  it('a deleted field is not there', () => {
    const { world, app, user, salary, table } = setUp();
    world.grant(user, app, 'owner');
    world.trash('field', salary);
    expect(table().fields.has(salary)).toBe(false);
  });
});

describe('record rules', () => {
  it('no rule applies: all records', () => {
    const { world, app, user, staff, table } = setUp();
    world.grant(user, app, 'viewer');
    world.recordRule(world.user(), staff, 'none');
    expect(table().recordFilters).toBeNull();
  });
  it('records that match at least one rule that applies', () => {
    const { world, app, user, staff, boss, salary, table } = setUp();
    world.grant(user, app, 'viewer');
    world.recordRule(everyone, staff, 'none');
    expect(table().recordFilters).toEqual([]);
    const [own, low] = [is(boss, { actor: 'currentUser' }), is(salary, 1)];
    world.recordRule(user, staff, own);
    world.recordRule(world.group(user), staff, low);
    expect(table().recordFilters).toEqual(expect.arrayContaining([own, low]));
    expect(table().recordFilters).toHaveLength(2);
    world.recordRule(byRole('viewer'), staff, 'all');
    expect(table().recordFilters).toBeNull();
  });
  it('a rule whose field was deleted matches nothing and never becomes wider', () => {
    const { world, app, user, staff, boss, table } = setUp();
    world.grant(user, app, 'viewer');
    world.recordRule(everyone, staff, { match: 'all', items: [{ fieldId: boss, operator: 'isEmpty' }] });
    world.trash('field', boss);
    const filters = table().recordFilters;
    expect(filters).toHaveLength(1);
    const live = world.store.fieldsOf(staff.id).filter((field) => !field.inTrash) as unknown as Field[];
    expect(compileFilter(filters![0]!, context(live))(record({}))).toBe(false);
  });
  it.each([['an empty filter', { match: 'all', items: [] }], ['an empty subgroup', { match: 'any', items: [{ match: 'all', items: [] }] }], ['nonsense', { hello: 1 }], ['a number', 5]])('%s in the database counts as none', (_name, stored) => {
    const { world, app, user, staff, table } = setUp();
    world.grant(user, app, 'viewer');
    world.recordRule(everyone, staff, stored);
    expect(table().recordFilters).toEqual([]);
  });
});

describe('who is not limited by rules', () => {
  it('Owners and people with access.manage, and what shows their view', () => {
    const { world, app, staff, salary, user } = setUp();
    const admin = world.user();
    world.grant(user, app, 'owner');
    world.grant(admin, app, world.role(10, ['record.read', 'access.manage']));
    world.fieldRule(everyone, salary, 'hidden');
    world.recordRule(everyone, staff, 'none');
    const open = (actor: Parameters<typeof world.service.table>[0]) => { const table = world.service.table(actor, { via: 'base' }, staff.id); return [table.recordFilters, table.fields.get(salary)]; };
    expect(open(signedIn(user))).toEqual([null, 'editable']);
    expect(open(signedIn(admin))).toEqual([null, 'readOnly']);
    expect(open(world.token(user, [app.id], false))).toEqual([null, 'readOnly']);
    expect(open(viewAs(admin, user, app.id))).toEqual([null, 'readOnly']);
  });
  it('but not where a lower role replaced it', () => {
    const { world, app, staff, salary, user, table } = setUp();
    world.grant(user, app, 'owner');
    world.grant(user, staff, 'editor');
    world.fieldRule(everyone, salary, 'hidden');
    expect(table().fields.get(salary)).toBe('hidden');
  });
});

describe('a custom role without reading', () => {
  it('opens no field and no record, whatever else it contains', () => {
    const { world, app, user, table } = setUp();
    world.grant(user, app, world.role(50, ['record.delete', 'record.update', 'record.create', 'schema.manage']));
    expect(table()).toMatchObject({ fields: new Map(), recordFilters: [] });
  });
});
