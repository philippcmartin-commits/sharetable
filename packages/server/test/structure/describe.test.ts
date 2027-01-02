import { describe, expect, it } from 'vitest';
import type { Id } from '@toastable/shared';
import * as structure from '../../src/data/structure/index.ts';
import { code, office } from './office.ts';
import { input, view } from './workshop.ts';

type FieldId = Id<'field'>;

describe('what the base looks like for each person', () => {
  it('leaves out hidden tables and fields, and what they are used for', () => {
    const o = office();
    o.fieldRule(o.viewer, o.rate, 'hidden');
    const double = o.field(o.clients, input('Double', 'formula', { formula: '{Rate} * 2 & {Status}' }));
    const big = o.field(o.projects, input('Big', 'count', { linkFieldId: o.client, filter: { match: 'all', items: [{ fieldId: o.rate, operator: 'gt', value: 987654321 }, { fieldId: o.status, operator: 'is', value: 'open' }] } }));
    const text = JSON.stringify(o.describeFor(o.viewer));
    expect([text.includes('"Rate"'), text.includes('987654321')]).toEqual([false, false]);
    expect(o.fieldFor(o.viewer, o.clients, double.id)).toMatchObject({ incomplete: true, access: 'readOnly', options: { formula: `{${o.rate}} * 2 & {Status}` } });
    expect(o.fieldFor(o.viewer, o.projects, big.id)).toMatchObject({ incomplete: true, options: { filter: { items: [{ fieldId: o.status }] } } });
    expect(o.fieldFor(o.editor, o.clients, double.id)).not.toHaveProperty('incomplete');
    expect(o.fieldFor(o.editor, o.clients, o.rate)).toMatchObject({ access: 'editable' });
    const single = o.person('viewer', { level: 'table', id: o.projects });
    const seen = o.describeFor(single);
    expect([seen.tables.map((table) => table.id), seen.permissions, JSON.stringify(seen).includes('Clients')]).toEqual([[o.projects], [], false]);
  });
  it('says that a setting has more than is shown', () => {
    const o = office();
    const at = o.field(o.clients, input('Changed', 'modifiedTime', { withTime: true, watchedFieldIds: [o.rate, o.status] })).id;
    o.fieldRule(o.viewer, o.rate, 'hidden');
    o.fieldRule(o.viewer, o.name, 'hidden');
    o.fieldRule(o.viewer, o.client, 'hidden');
    expect(o.tableFor(o.viewer, o.clients).primaryFieldId).toBe(null);
    expect(o.fieldFor(o.viewer, o.clients, at)).toMatchObject({ incomplete: true, options: { watchedFieldIds: [o.status] } });
    expect(o.fieldFor(o.viewer, o.clients, o.back)).toMatchObject({ incomplete: true, options: { reverseFieldId: null } });
    expect(o.fieldFor(o.editor, o.clients, o.back)).toMatchObject({ options: { reverseFieldId: o.client } });
  });
  it('lists only workspaces and bases one can open', () => {
    const o = office();
    const other = o.workspace();
    o.run("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES ('appAAAAAAAAAAAAAA', ?, 'Other', 'UTC', 1, 'x')", other.id);
    const single = o.person('viewer', { level: 'table', id: o.projects });
    const list = (who: Id<'user'>) => structure.listWorkspaces(o.context, o.as(who)).map((ws) => [ws.id, ws.bases.map((base) => base.id), ws.permissions.length > 0]);
    expect(list(o.owner)).toEqual([[o.ws.id, [o.base.id], true]]);
    expect(list(o.viewer)).toEqual([[o.ws.id, [o.base.id], false]]);
    expect(list(single)).toEqual([[o.ws.id, [o.base.id], false]]);
    expect(list(o.user())).toEqual([]);
  });
  it('names as destinations exactly what one could open', () => {
    const o = office();
    o.run("INSERT INTO interfaces (id, base_id, name, description, position, created_at) VALUES ('itfAAAAAAAAAAAAAA', ?, 'Board', '', 1, 'x')", o.base.id);
    const single = o.person('viewer', { level: 'table', id: o.projects });
    const guest = o.person('viewer', { level: 'interface', id: 'itfAAAAAAAAAAAAAA' });
    const list = (who: Id<'user'>) => structure.listDestinations(o.context, o.as(who)).bases.map(({ id, tables, interfaces }) => [id, tables.map((one) => one.id).sort(), interfaces.map((one) => one.name)]);
    const all = o.describeFor(o.owner).tables.map(({ id }) => id).sort();
    expect(all.length).toBeGreaterThan(1);
    expect(list(o.owner)).toEqual([[o.base.id, all, ['Board']]]);
    // A role on the base alone opens no interface that isn't told to them elsewhere, and a role on an interface no table.
    expect(list(single)).toEqual([[o.base.id, [o.projects], []]]);
    expect(list(guest)).toEqual([[o.base.id, [], ['Board']]]);
    expect(list(o.user())).toEqual([]);
    o.run("UPDATE bases SET deleted_at = 'x' WHERE id = ?", o.base.id);
    expect(list(o.owner)).toEqual([]);
  });
  it('is not found by someone without any access, like one that does not exist', () => {
    const o = office();
    expect(() => o.describeFor(o.user())).toThrow(/does not exist, or/);
    expect(() => structure.readBase(o.context, o.as(), 'appAAAAAAAAAAAAAA')).toThrow(/does not exist, or/);
  });
});

describe('views', () => {
  function gallery() {
    const o = office();
    const place = { baseId: o.base.id, tableId: o.clients };
    const make = (config = {}, more = {}, who = o.owner) => structure.createView(o.context, o.as(who), place, view(config, more)).id;
    const save = (id: Id<'view'>, config = {}, more = {}, who = o.owner) => structure.updateView(o.context, o.as(who), place, id, view(config, more));
    const seen = (who: Id<'user'>, id: Id<'view'>) => o.tableFor(who, o.clients).views.find((one) => one.id === id);
    return { ...o, place, make, save, seen };
  }
  const rich = (o: { rate: FieldId; status: FieldId }) => ({
    filter: { match: 'all', items: [{ fieldId: o.rate, operator: 'gt', value: 987654321 }, { fieldId: o.status, operator: 'is', value: 'open' }] },
    sort: [{ fieldId: o.rate, direction: 'desc' }, { fieldId: o.status, direction: 'asc' }], fields: [{ fieldId: o.rate, hidden: false, width: 111 }, { fieldId: o.status, hidden: false, width: 222 }],
  });
  it('say what someone who cannot see a field may know', () => {
    const g = gallery();
    g.fieldRule(g.viewer, g.rate, 'hidden');
    const [open, closed] = [g.make({ ...rich(g), mayReveal: true }), g.make(rich(g))];
    expect([g.seen(g.viewer, open)?.state, g.seen(g.viewer, closed)?.state, g.seen(g.editor, closed)?.state]).toEqual(['partial', 'blocked', 'complete']);
    for (const id of [open, closed]) {
      const text = JSON.stringify(g.seen(g.viewer, id));
      expect([text.includes(g.rate), text.includes('987654321'), text.includes('111'), text.includes('222')]).toEqual([false, false, false, true]);
    }
  });
  it('leave out groups, colours and form questions that would say something about a hidden field', () => {
    const g = gallery();
    g.fieldRule(g.viewer, g.rate, 'hidden');
    const about = (fieldId: FieldId, operator: string, value: unknown) => ({ match: 'all', items: [{ fieldId, operator, value }] });
    const grid = g.make({
      group: [g.rate, g.status].map((fieldId) => ({ fieldId, direction: 'asc' })), mayReveal: true,
      color: { by: 'conditions', rules: [{ filter: about(g.rate, 'gt', 100), color: 'red' }, { filter: about(g.status, 'is', 'open'), color: 'blue' }] },
    });
    const question = (fieldId: FieldId, showIf: unknown = null) => ({ fieldId, label: 'Label of ' + fieldId, help: '', asked: true, required: false, showIf, linkChoices: null });
    const form = g.make({
      type: 'form', title: 'Form', intro: '', thanks: 'Thanks',
      fields: [question(g.name), question(g.rate), question(g.status, about(g.rate, 'gt', 100))],
    });
    for (const id of [grid, form]) {
      const text = JSON.stringify(g.seen(g.viewer, id));
      expect([text.includes(g.rate), text.includes('987654321'), text.includes(g.status)]).toEqual([false, false, true]);
      expect(JSON.stringify(g.seen(g.editor, id))).toContain(g.rate);
    }
  });
  it('of one person reveal nothing after a right is taken away', () => {
    const g = gallery();
    const mine = g.make({ ...rich(g), mayReveal: true }, { personal: true }, g.editor);
    g.fieldRule(g.editor, g.rate, 'hidden');
    expect(g.seen(g.editor, mine)?.state).toBe('blocked');
  });
  it('of one person are unknown to all others', () => {
    const g = gallery();
    const mine = g.make({}, { personal: true }, g.viewer);
    expect([g.seen(g.viewer, mine)?.personal, g.seen(g.owner, mine)]).toEqual([true, undefined]);
    expect([code(() => g.save(mine)), code(() => structure.removeView(g.context, g.as(), g.place, mine))]).toEqual(['notFound', 'notFound']);
    g.save(mine, {}, { personal: true, name: 'Renamed' }, g.viewer);
    expect(code(() => g.save(mine, {}, { personal: false }, g.viewer))).toBe('notAllowed');
    expect(code(() => g.save(g.make(), {}, { personal: true }, g.viewer))).toBe('notAllowed');
  });
  it('cannot use a field the person does not see, and keep what they cannot see', () => {
    const g = gallery();
    g.fieldRule(g.creator, g.rate, 'hidden');
    expect(() => g.make({ sort: [{ fieldId: g.rate, direction: 'asc' }] }, {}, g.creator)).toThrow(/not in this table/);
    expect(() => g.save(g.make(rich(g)), {}, {}, g.creator)).toThrow(/cannot see/);
    const columns = g.make({ fields: rich(g).fields });
    g.save(columns, { fields: [{ fieldId: g.status, hidden: true, width: 333 }] }, {}, g.creator);
    expect(g.seen(g.owner, columns)?.config?.fields).toEqual([{ fieldId: g.status, hidden: true, width: 333 }, { fieldId: g.rate, hidden: false, width: 111 }]);
  });
  it('stay as they are while locked', () => {
    const g = gallery();
    const id = g.make({}, { locked: true });
    expect(() => g.save(id, { rowHeight: 'tall' }, { locked: true })).toThrow(/locked/);
    g.save(id, {}, { locked: true, name: 'New name' });
    g.save(id, { rowHeight: 'tall' });
  });
  it('fit the table', () => {
    const g = gallery();
    expect(() => g.make({ sort: [{ fieldId: g.title, direction: 'asc' }] })).toThrow(/not in this table/);
    expect(() => g.make({ filter: { match: 'all', items: [{ fieldId: g.rate, operator: 'contains', value: 'x' }] } })).toThrow(/no such condition/);
    expect(() => g.make({ type: 'kanban', stackFieldId: g.rate, coverFieldId: null })).toThrow(/stacks/);
  });
  it('leave at least one for everybody', () => {
    const g = gallery();
    const [first] = g.tableFor(g.owner, g.clients).views;
    expect(() => structure.removeView(g.context, g.as(), g.place, first!.id)).toThrow(/at least one/);
    g.make();
    structure.removeView(g.context, g.as(), g.place, first!.id);
  });
  it('tell open screens about a change', () => {
    const g = gallery();
    let told = 0;
    g.store.onCommit(({ schemaChanged }) => { if (schemaChanged) told += 1; });
    g.save(g.make());
    expect(told).toBe(2);
  });
});
