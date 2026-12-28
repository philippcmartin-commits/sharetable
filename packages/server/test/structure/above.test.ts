import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import * as structure from '../../src/data/structure/index.ts';
import { code, office } from './office.ts';
import { input, view } from './workshop.ts';

type FieldId = Id<'field'>;
/** The Creator sees only clients with the rate 5, so not the secret one with 98765. */
function limited() {
  const o = office();
  const [acme, secret] = [o.add(o.clients, { [o.name]: 'Acme', [o.rate]: 5 }), o.add(o.clients, { [o.name]: 'Secret Corp', [o.rate]: 98765 })];
  const site = o.add(o.projects, { [o.title]: 'Site', [o.client]: [acme, secret] });
  const lookup = o.field(o.projects, input('Rates', 'lookup', { linkFieldId: o.client, targetFieldId: o.rate, filter: null })).id;
  o.recordRule(o.creator, { id: o.clients }, { match: 'all', items: [{ fieldId: o.rate, operator: 'eq', value: 5 }] });
  const by = () => o.as(o.creator);
  const restore = (id: string, who = by()) => structure.restore(o.context, who, o.base.id, id);
  const formula = (text: string) => input('Copy', 'formula', { formula: text });
  const removeTable = (id: Id<'table'>, who = by()) => structure.removeTable(o.context, who, o.base.id, id);
  return { ...o, acme, secret, site, lookup, by, restore, formula, removeTable };
}

describe('a builder who sees only some records', () => {
  it('cannot build on a lookup while its link is away and then bring the link back', () => {
    const o = limited();
    o.removeField(o.projects, o.client, o.by());
    expect(code(() => o.field(o.projects, o.formula('{Rates} & ""'), o.by()))).toBe('done');
    expect(code(() => o.restore(o.client))).toBe('notAllowed');
    expect(o.schema().fields.has(o.client)).toBe(false);
    expect(code(() => o.restore(o.client, o.as()))).toBe('done');
  });
  it('cannot do it with the whole table either', () => {
    const o = limited();
    o.removeTable(o.clients);
    expect(code(() => o.field(o.projects, o.formula('{Rates} & ""'), o.by()))).toBe('done');
    expect([code(() => o.restore(o.clients)), code(() => o.restore(o.clients, o.as()))]).toEqual(['notAllowed', 'done']);
    expect(o.wrong()).toEqual([]);
  });
  it('cannot bring back a table with a rollup over records they cannot see, but someone who sees all can', () => {
    const o = limited();
    o.field(o.projects, input('Sum', 'rollup', { linkFieldId: o.client, targetFieldId: o.rate, formula: 'SUM(values)', filter: null }));
    o.removeTable(o.projects);
    expect([code(() => o.restore(o.projects)), code(() => o.restore(o.projects, o.as()))]).toEqual(['notAllowed', 'done']);
  });
  it('is stopped over several steps too: formula, lookup in the other table, formula on that', () => {
    const o = limited();
    const label = o.field(o.clients, input('Label', 'formula', { formula: '{Name}' })).id;
    const labels = o.field(o.projects, input('Labels', 'lookup', { linkFieldId: o.client, targetFieldId: label, filter: null })).id;
    o.field(o.projects, o.formula('{Labels} & "!"'));
    expect(labels).toBeTruthy();
    expect(code(() => o.change(o.clients, label, input('Label', 'formula', { formula: '{Rate} & ""' }), false, o.by()))).toBe('notAllowed');
    expect(code(() => o.change(o.clients, label, input('Label', 'formula', { formula: '{Rate} & ""' })))).toBe('done');
  });
  it('still builds where nothing hidden is involved', () => {
    const o = limited();
    const done = (work: () => unknown) => expect(code(work)).toBe('done');
    // Someone else counts the clients and adds up their rates.
    o.field(o.projects, input('Clients', 'count', { linkFieldId: o.client, filter: null }));
    o.field(o.projects, input('Sum', 'rollup', { linkFieldId: o.client, targetFieldId: o.rate, formula: 'SUM(values)', filter: null }));
    const note = o.field(o.projects, input('Note', 'text'), o.by()).id;
    const copy = o.field(o.projects, o.formula('{Note} & "."'), o.by()).id;
    done(() => o.change(o.projects, note, input('Note', 'longText', { rich: false }), false, o.by()));
    done(() => o.change(o.projects, note, input('Remark', 'longText', { rich: false }), false, o.by()));
    done(() => o.change(o.projects, copy, o.formula('{Remark} & "?"'), false, o.by()));
    done(() => { o.removeField(o.projects, copy, o.by()); o.restore(copy); });
    // Another format changes no value, and a count shows no names.
    done(() => o.change(o.clients, o.rate, input('Rate', 'number', { precision: 2 }), false, o.by()));
    done(() => structure.updateTable(o.context, o.by(), o.base.id, o.clients, { primaryFieldId: o.status }));
    expect(o.wrong()).toEqual([]);
  });
  it('does not learn through a rollup which records a hidden link joins', () => {
    const o = office();
    const label = o.field(o.clients, input('Label', 'formula', { formula: '{Name}' })).id;
    o.field(o.projects, input('All', 'rollup', { linkFieldId: o.client, targetFieldId: label, formula: 'ARRAYJOIN(values)', filter: null }));
    const change = () => code(() => o.change(o.clients, label, input('Label', 'formula', { formula: 'RECORD_ID()' }), false, o.as(o.creator)));
    const rule = o.fieldRule(o.creator, o.client, 'hidden');
    expect(change()).toBe('notAllowed');
    o.run('DELETE FROM field_rules WHERE id = ?', rule);
    expect(change()).toBe('done');
  });
  it('cannot save a view that has a condition on a field that was hidden before it went to the trash', () => {
    const o = office();
    const filter = { match: 'all', items: [{ fieldId: o.status, operator: 'is', value: 'sued' }] };
    const { id } = structure.createView(o.context, o.as(), { baseId: o.base.id, tableId: o.clients }, view({ filter }));
    const rule = o.fieldRule(o.creator, o.status, 'hidden');
    o.removeField(o.clients, o.status);
    const save = () => code(() => structure.updateView(o.context, o.as(o.creator), { baseId: o.base.id, tableId: o.clients }, id, view()));
    expect(save()).toBe('notAllowed');
    o.run('DELETE FROM field_rules WHERE id = ?', rule);
    expect(save()).toBe('done');
  });
  it('is also refused below a result they cannot see, because a lookup elsewhere may show it to them', () => {
    const o = limited();
    const label = o.field(o.clients, input('Label', 'formula', { formula: '{Name}' })).id;
    const all: FieldId = o.field(o.projects, input('All', 'rollup', { linkFieldId: o.client, targetFieldId: label, formula: 'ARRAYJOIN(values)', filter: null })).id;
    o.fieldRule(o.creator, all, 'hidden');
    expect(code(() => o.change(o.clients, label, input('Label', 'formula', { formula: '{Rate} & ""' }), false, o.by()))).toBe('notAllowed');
  });
});
