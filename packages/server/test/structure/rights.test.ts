import { describe, expect, it } from 'vitest';
import type { Actor } from '@sharetable/shared';
import * as structure from '../../src/data/structure/index.ts';
import type { Builder } from '../../src/data/structure/index.ts';
import { is, signedIn } from '../access/world.ts';
import { code, office } from './office.ts';
import { input, view } from './workshop.ts';

describe('who may build', () => {
  /** What each function answers for the role. Every attempt that works is undone by a new office. */
  const attempts: Record<string, (o: ReturnType<typeof office>, who: Builder) => unknown> = {
    createWorkspace: ({ context }, who) => structure.createWorkspace(context, who, 'New'),
    updateWorkspace: ({ context, ws }, who) => structure.updateWorkspace(context, who, ws.id, 'New'),
    removeWorkspace: ({ context, ws }, who) => structure.removeWorkspace(context, who, ws.id),
    createBase: ({ context, ws }, who) => structure.createBase(context, who, ws.id, { name: 'New', timeZone: 'UTC' }),
    updateBase: ({ context, base }, who) => structure.updateBase(context, who, base.id, { name: 'New' }),
    removeBase: ({ context, base }, who) => structure.removeBase(context, who, base.id),
    readBase: ({ context, base }, who) => structure.readBase(context, who, base.id),
    createTable: ({ context, base }, who) => structure.createTable(context, who, base.id, { name: 'New', description: '', fields: [input('Name', 'text')] }),
    updateTable: ({ context, base, clients }, who) => structure.updateTable(context, who, base.id, clients, { name: 'New' }),
    removeTable: ({ context, base, projects }, who) => structure.removeTable(context, who, base.id, projects),
    createField: ({ w, clients }, who) => w.field(clients, input('New', 'text'), who),
    updateField: ({ w, clients, status }, who) => w.change(clients, status, input('New', 'number', { precision: 0 }), false, who),
    removeField: ({ w, clients, status }, who) => w.removeField(clients, status, who),
    createView: ({ context, base, clients }, who) => structure.createView(context, who, { baseId: base.id, tableId: clients }, view()),
    personalView: ({ context, base, clients }, who) => structure.createView(context, who, { baseId: base.id, tableId: clients }, view({}, { personal: true })),
    listTrash: ({ context, base }, who) => structure.listTrash(context, who, base.id).length,
  };
  const DONE = Object.fromEntries(Object.keys(attempts).map((name) => [name, 'done']));
  const no = (kind: string, ...names: string[]) => Object.fromEntries(names.map((name) => [name, kind]));
  const PLACES = ['updateWorkspace', 'removeWorkspace', 'createBase'];
  const BUILD = ['createTable', 'updateTable', 'removeTable', 'createField', 'updateField', 'removeField'];
  const tryAll = (who: (o: ReturnType<typeof office>) => Builder) => Object.fromEntries(Object.entries(attempts).map(([name, attempt]) => { const o = office(); return [name, code(() => attempt(o, who(o)))]; }));

  it.each<[string, Record<string, string>]>([
    ['owner', { ...DONE, ...no('notAllowed', 'createWorkspace') }],
    ['owner of the base', { ...DONE, ...no('notAllowed', 'createWorkspace'), ...no('notFound', ...PLACES) }],
    ['creator', { ...DONE, ...no('notAllowed', 'createWorkspace', 'removeBase'), ...no('notFound', ...PLACES) }],
    ['editor', { ...DONE, ...no('notAllowed', 'createWorkspace', 'updateBase', 'removeBase', 'createView', ...BUILD), ...no('notFound', ...PLACES) }],
    ...['commenter', 'viewer'].map((role): [string, Record<string, string>] => [role, { ...DONE, ...no('notAllowed', 'createWorkspace', 'updateBase', 'removeBase', 'createView', ...BUILD), ...no('notFound', ...PLACES) }]),
    ['stranger', { ...Object.fromEntries(Object.keys(attempts).map((name) => [name, 'notFound'])), createWorkspace: 'notAllowed' }],
  ])('%s', (role, expected) => {
    expect(tryAll((o) => o.as(role === 'stranger' ? o.user() : role === 'owner' ? o.owner : o.person(role.split(' ')[0]!)))).toEqual(expected);
  });
  it('nobody while looking through the eyes of another, and no token without the right to write', () => {
    const reading = { readBase: 'done', listTrash: 'done' };
    const looking = tryAll((o) => o.as({ ...signedIn(o.owner), viewingAs: { userId: o.creator, baseId: o.base.id } } as Actor));
    const token = tryAll((o) => o.as(o.token(o.owner, [o.base.id], false)));
    for (const answers of [looking, token]) for (const [name, answer] of Object.entries(answers)) expect([name, answer]).toEqual([name, reading[name as 'readBase'] ?? expect.not.stringMatching('done')]);
  });
});

describe('building does not show more than one may see', () => {
  function limited() {
    const o = office();
    o.fieldRule(o.creator, o.rate, 'hidden');
    return { ...o, who: () => o.as(o.creator) };
  }
  it('gives a hidden field the same answer as none', () => {
    const o = limited();
    const attempts: [string, unknown][] = [
      ['formula', { formula: '{Rate} * 2' }], ['formula', { formula: `{${o.rate}} * 2` }],
      ['modifiedTime', { withTime: true, watchedFieldIds: [o.rate] }],
    ];
    const ghost = 'fldAAAAAAAAAAAAAA';
    for (const [type, options] of attempts) {
      const message = (value: unknown) => { try { o.field(o.clients, input('New', type, value), o.who()); return 'done'; } catch (error) { return (error as Error).message; } };
      const other = JSON.parse(JSON.stringify(options).replaceAll(o.rate, ghost).replaceAll('Rate', 'Nope'));
      expect(message(options)).toBe(message(other));
      expect(message(options)).not.toBe('done');
    }
    for (const type of ['lookup', 'rollup']) {
      const options = { linkFieldId: o.client, targetFieldId: o.rate, filter: null, ...(type === 'rollup' ? { formula: 'SUM(values)' } : {}) };
      expect(() => o.field(o.projects, input('New', type, options), o.who())).toThrow(/not in the linked table/);
    }
    expect(() => o.field(o.projects, input('New', 'count', { linkFieldId: o.client, filter: { match: 'all', items: [{ fieldId: o.rate, operator: 'gt', value: 5 }] } }), o.who())).toThrow(/not in this table/);
    expect([code(() => o.change(o.clients, o.rate, input('Rate', 'text'), false, o.who())), code(() => o.removeField(o.clients, o.rate, o.who()))]).toEqual(['notFound', 'notFound']);
  });
  it('refuses a result that goes through a visible field to a hidden one', () => {
    const o = limited();
    const lookup = o.field(o.projects, input('Rates', 'lookup', { linkFieldId: o.client, targetFieldId: o.rate, filter: null }));
    expect(() => o.field(o.projects, input('Sum', 'formula', { formula: 'SUM({Rates})' }), o.who())).toThrow(/cannot see/);
    expect(o.schema().fields.has(lookup.id)).toBe(true);
    expect(o.schema().tables.get(o.projects)!.fields.map((field) => field.name)).not.toContain('Sum');
  });
  it('refuses to count records that the person cannot see', () => {
    const o = office();
    o.recordRule(o.creator, { id: o.clients }, is(o.status, 'open'));
    expect(() => o.field(o.projects, input('Clients', 'count', { linkFieldId: o.client, filter: null }), o.as(o.creator))).toThrow(/records you cannot see/);
    expect(() => o.field(o.projects, input('Names', 'formula', { formula: '{Client} & ""' }), o.as(o.creator))).toThrow(/records you cannot see/);
    o.field(o.projects, input('Status', 'lookup', { linkFieldId: o.client, targetFieldId: o.status, filter: null }), o.as(o.creator));
    expect(() => o.change(o.clients, o.name, input('Name', 'longText', { rich: false }), false, o.as(o.creator))).toThrow(/only some records/);
    o.change(o.clients, o.name, input('Client name', 'text'), false, o.as(o.creator));
  });
  it('warns when others see less than the new field shows', () => {
    const o = limited();
    o.recordRule(o.editor, { id: o.clients }, is(o.status, 'open'));
    expect(o.field(o.clients, input('Double', 'formula', { formula: '{Rate} * 2' })).warnings).toHaveLength(1);
    expect(o.field(o.projects, input('Sum', 'rollup', { linkFieldId: o.client, targetFieldId: o.rate, filter: null, formula: 'SUM(values)' })).warnings).toHaveLength(2);
    expect(o.field(o.clients, input('Plain', 'formula', { formula: '{Status}' })).warnings).toEqual([]);
  });
  it('keeps fields that access rules read for people who manage access', () => {
    const o = office();
    const stage = o.field(o.clients, input('Stage', 'formula', { formula: '{Status}' }));
    o.recordRule(o.viewer, { id: o.clients }, is(stage.id, 'open'));
    const who = () => o.as(o.creator);
    expect(() => o.change(o.clients, o.status, input('Status', 'number', { precision: 0 }), false, who())).toThrow(/access rule/);
    expect(() => o.removeField(o.clients, o.status, who())).toThrow(/access rule/);
    expect(() => o.change(o.clients, stage.id, input('Stage', 'formula', { formula: '"open"' }), false, who())).toThrow(/access rule/);
    o.change(o.clients, o.status, input('State', 'text'), false, who());
    o.change(o.clients, o.status, input('Status', 'longText', { rich: false }), false, o.as());
  });
  it('lets a builder turn telling people on and off, also for a field that an access rule reads', () => {
    const o = office();
    const lead = o.field(o.clients, input('Lead', 'singleUser'));
    expect(o.schema().fields.get(lead.id)?.options).toEqual({ notify: true });
    o.recordRule(o.viewer, { id: o.clients }, is(lead.id, 'open'));
    o.change(o.clients, lead.id, input('Lead', 'singleUser', { notify: false }), false, o.as(o.creator));
    expect(o.schema().fields.get(lead.id)?.options).toEqual({ notify: false });
    expect(() => o.change(o.clients, lead.id, input('Lead', 'multiUser', { notify: false }), false, o.as(o.creator))).toThrow(/access rule/);
  });
  it('needs rights on both tables of a link', () => {
    const o = office();
    const builder = o.person('creator', { level: 'table', id: o.projects });
    const who = () => o.as(builder);
    expect(code(() => o.field(o.projects, input('Second', 'link', { tableId: o.clients }), who()))).toBe('invalidValue');
    o.grant(builder, { level: 'table', id: o.clients }, 'viewer');
    expect(() => o.field(o.projects, input('Second', 'link', { tableId: o.clients }), who())).toThrow(/without a field on the other side/);
    o.field(o.projects, input('Second', 'link', { tableId: o.clients, withReverse: false }), who());
    expect(() => o.change(o.projects, o.client, input('Client', 'text'), false, who())).toThrow(/linked table/);
    expect(() => o.removeField(o.projects, o.client, who())).toThrow(/linked table/);
  });
  it('refuses a filter that reads hidden values through a lookup', () => {
    const o = limited();
    const rates = o.field(o.projects, input('Rates', 'lookup', { linkFieldId: o.client, targetFieldId: o.rate, filter: null })).id;
    const tasks = o.table('Tasks', input('Name', 'text'), input('Project', 'link', { tableId: o.projects })).fieldIds;
    const taskTable = o.schema().fields.get(tasks[0]!)!.tableId;
    const options = { linkFieldId: tasks[1], filter: { match: 'all', items: [{ fieldId: rates, operator: 'gt', value: 5 }] } };
    expect(() => o.field(taskTable, input('Expensive', 'count', options), o.who())).toThrow(/cannot see/);
    o.field(taskTable, input('Expensive', 'count', options));
    const states = o.field(o.projects, input('States', 'lookup', { linkFieldId: o.client, targetFieldId: o.status, filter: null })).id;
    o.recordRule(o.creator, { id: o.clients }, is(o.status, 'open'));
    expect(() => o.field(taskTable, input('Open', 'count', { ...options, filter: { match: 'all', items: [{ fieldId: states, operator: 'contains', value: 'open' }] } }), o.who())).toThrow(/records you cannot see/);
  });
  it('refuses to change a field whose definition the person sees only in part', () => {
    const o = office();
    const hidden = { match: 'all', items: [{ fieldId: o.rate, operator: 'gt', value: 5 }, { fieldId: o.status, operator: 'is', value: 'open' }] };
    const shown = { match: 'all', items: [hidden.items[1]] };
    const link = { linkFieldId: o.client, filter: hidden };
    const made = [
      input('Seen', 'lookup', { ...link, targetFieldId: o.name }), input('Sum', 'rollup', { ...link, targetFieldId: o.name, formula: 'COUNTA(values)' }), input('Count', 'count', link),
    ].map((one) => ({ one, table: o.projects, id: o.field(o.projects, one).id, cut: { ...one, options: { ...one.options as object, filter: shown } } as typeof one }));
    const watched = input('Changed', 'modifiedBy', { watchedFieldIds: [o.rate, o.status] });
    const formula = input('Double', 'formula', { formula: 'IF({Status}, {Rate} * 2)' });
    made.push({ one: watched, table: o.clients, id: o.field(o.clients, watched).id, cut: input('Changed', 'modifiedBy', { watchedFieldIds: [o.status] }) });
    made.push({ one: formula, table: o.clients, id: o.field(o.clients, formula).id, cut: input('Double', 'formula', { formula: '{Status}' }) });
    const stored = () => made.map(({ id }) => JSON.stringify(o.schema().fields.get(id)));
    const before = stored();
    o.fieldRule(o.creator, o.rate, 'hidden');
    for (const { one, table, id, cut } of made) {
      expect(o.fieldFor(o.creator, table, id), one.type).toMatchObject({ incomplete: true });
      for (const change of [cut, { ...cut, name: 'Other' }, input('Text', 'text')]) for (const dry of [true, false]) expect(() => o.change(table, id, change, dry, o.as(o.creator)), one.type).toThrow(/uses a field you cannot see/);
    }
    expect(stored()).toEqual(before);
    // Gone for everyone is not hidden, and a link keeps its other side by itself.
    o.removeField(o.clients, o.rate);
    for (const { table, id, cut } of made) o.change(table, id, cut, false, o.as(o.creator));
    o.fieldRule(o.creator, o.back, 'hidden');
    o.change(o.projects, o.client, input('Customer', 'link', { tableId: o.clients }), false, o.as(o.creator));
    expect(o.schema().fields.get(o.client)).toMatchObject({ name: 'Customer', options: { reverseFieldId: o.back } });
  });
  it('refuses names of linked records that the person cannot read', () => {
    const o = office();
    const note = o.field(o.projects, input('Note', 'text')).id;
    o.fieldRule(o.creator, o.name, 'hidden');
    expect(() => o.field(o.projects, input('Names', 'formula', { formula: '{Client} & ""' }), o.as(o.creator))).toThrow(/field you cannot see/);
    expect(() => o.change(o.projects, o.client, input('Client', 'text'), false, o.as(o.creator))).toThrow(/names of the linked/);
    expect(() => o.change(o.projects, note, input('Note', 'link', { tableId: o.clients }), false, o.as(o.creator))).toThrow(/names of the linked/);
  });
  it('refuses to look up or write down names of records that the person cannot see', () => {
    const o = office();
    const note = o.field(o.projects, input('Note', 'text')).id;
    o.recordRule(o.creator, { id: o.clients }, is(o.status, 'open'));
    expect(() => o.change(o.projects, o.client, input('Client', 'text'), false, o.as(o.creator))).toThrow(/only some records/);
    expect(() => o.change(o.projects, note, input('Note', 'link', { tableId: o.clients }), false, o.as(o.creator))).toThrow(/only some records/);
  });
  it('keeps tables and naming fields that access rules read for people who manage access', () => {
    const o = office();
    o.recordRule(o.viewer, { id: o.projects }, { match: 'all', items: [{ fieldId: o.client, operator: 'contains', value: 'Acme' }] });
    const table = { baseId: o.base.id, tableId: o.clients };
    expect(() => structure.updateTable(o.context, o.as(o.creator), table.baseId, table.tableId, { primaryFieldId: o.status })).toThrow(/access rule/);
    expect(() => structure.removeTable(o.context, o.as(o.creator), table.baseId, table.tableId)).toThrow(/access rule/);
    structure.updateTable(o.context, o.as(), table.baseId, table.tableId, { primaryFieldId: o.status });
    // Its own rules leave with it.
    o.recordRule(o.viewer, { id: o.clients }, is(o.status, 'open'));
    structure.removeTable(o.context, o.as(), table.baseId, table.tableId);
    expect(() => structure.restore(o.context, o.as(o.creator), o.base.id, o.clients)).toThrow(/access rule/);
    structure.restore(o.context, o.as(), o.base.id, o.clients);
  });
  it('lets a builder delete and restore a table that only its own rules read', () => {
    const o = office();
    o.recordRule(o.viewer, { id: o.clients }, is(o.status, 'open'));
    structure.removeTable(o.context, o.as(o.creator), o.base.id, o.clients);
    structure.restore(o.context, o.as(o.creator), o.base.id, o.clients);
  });
  it('does not rewrite a column that is read-only for the person', () => {
    const o = office();
    o.fieldRule(o.creator, o.status, 'readOnly');
    expect(() => o.change(o.clients, o.status, input('Status', 'number', { precision: 0 }), false, o.as(o.creator))).toThrow(/cannot edit/);
  });
});
