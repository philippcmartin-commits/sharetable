import { describe, expect, it } from 'vitest';
import type { TableDescription, ViewDescription } from '@sharetable/shared';
import { askFor, bothOf, defaultsFor } from '../../src/table/viewConfig.ts';
import type { ListConfig } from '../../src/table/viewConfig.ts';

const table = { id: 'tblA', fields: [['fldName', 'text'], ['fldState', 'singleSelect'], ['fldTags', 'multiSelect'], ['fldSum', 'formula']].map(([id, type]) => ({ id, type, access: 'editable' })) } as unknown as TableDescription;
const config = (more: object = {}) => ({ type: 'grid', filter: null, sort: [], group: [], fields: [], color: null, mayReveal: false, rowHeight: 'short', ...more }) as unknown as ListConfig;
const is = (fieldId: string, value: unknown, operator = 'is') => ({ fieldId, operator, value });
const all = (...items: unknown[]) => ({ match: 'all', items });
const view = (saved: ListConfig) => ({ id: 'viwA', config: saved }) as unknown as ViewDescription;

describe('what a view asks for', () => {
  it('leaves the filter with the server while it is the saved one', () => {
    const saved = config({ filter: all(is('fldState', 'selA')) });
    expect(askFor(table, view(saved), config({ filter: all(is('fldState', 'selA')), sort: [{ fieldId: 'fldName', direction: 'desc' }] }), ['fldName'], '').ask).toEqual({ viewId: 'viwA', sort: [{ field: 'fldName', direction: 'desc' }], group: [], fields: ['fldName', 'fldState'], summaries: [] });
    expect(askFor(table, view(saved), config({ filter: all(is('fldState', 'selB'), all(is('fldName', 'x'))) }), ['fldName'], '').ask).toMatchObject({ filter: { match: 'all', items: [{ field: 'fldState', operator: 'is', value: 'selB' }, { match: 'all', items: [{ field: 'fldName' }] }] } });
  });
  it('does not replace an order that uses a field this person can not see', () => {
    const saved = config({ sort: [{ fieldId: 'fldSecret', direction: 'asc' }] });
    expect('sort' in askFor(table, view(saved), saved, ['fldName'], '').ask).toBe(false);
  });
  it('leaves the colours with the server while they are the saved ones', () => {
    const rules = [{ filter: all(is('fldState', 'selA')), color: 'red' }, { filter: all(is('fldSecret', 'x')), color: 'blue' }];
    const saved = config({ color: { by: 'conditions', rules } });
    expect('colors' in askFor(table, view(saved), saved, [], '').ask).toBe(false);
    expect(askFor(table, view(saved), config({ filter: all(is('fldName', 'x')), color: saved.color }), [], '').ask.colors).toEqual([all({ field: 'fldState', operator: 'is', value: 'selA' }), all()]);
    expect(askFor(table, view(saved), config(), [], '').ask.colors).toEqual([]);
    expect(askFor(table, view(saved), config({ color: { by: 'option', fieldId: 'fldState' } }), [], '').ask).toMatchObject({ colors: [], fields: ['fldState'] });
    expect([...askFor(table, view(saved), saved, [], '').deciding].toSorted()).toEqual(['fldSecret', 'fldState']);
    expect('colors' in askFor(table, view(config()), config(), [], '').ask).toBe(false);
  });
  it('knows the fields that decide about the list, and sums only what is shown', () => {
    const { ask, deciding } = askFor(table, null, config({ group: [{ fieldId: 'fldState', direction: 'asc' }], fields: [{ fieldId: 'fldName', hidden: false, summary: 'filled' }, { fieldId: 'fldSum', hidden: true, summary: 'sum' }] }), ['fldName'], 'text');
    expect([[...deciding].toSorted(), ask.summaries, ask.search]).toEqual([['fldName', 'fldState'], [{ field: 'fldName', kind: 'filled' }], 'text']);
  });
});
describe('what the other views ask for', () => {
  it('a kanban is grouped by its stacks, and gets the field for them and the cover', () => {
    const kanban = { type: 'kanban', filter: null, sort: [], fields: [], color: null, mayReveal: false, stackFieldId: 'fldState', coverFieldId: 'fldTags' } as unknown as ListConfig;
    const { ask, deciding } = askFor(table, null, kanban, ['fldName'], '');
    expect([ask.group, ask.fields, [...deciding]]).toEqual([[{ field: 'fldState', direction: 'asc' }], ['fldName', 'fldState', 'fldTags'], ['fldState']]);
  });
  it('dates come in their order, unless the view has one', () => {
    const dated = (sort: unknown[]) => askFor(table, null, config({ type: 'calendar', startFieldId: 'fldSum', endFieldId: null, sort }), ['fldName'], '');
    expect([dated([]).ask.sort, dated([]).deciding.size]).toEqual([[{ field: 'fldSum', direction: 'asc' }], 0]);
    expect(dated([{ fieldId: 'fldName', direction: 'desc' }]).ask.sort).toEqual([{ field: 'fldName', direction: 'desc' }]);
  });
  it('joins two filters without a level more than needed', () => {
    const one = { field: 'fldName', operator: 'isEmpty' as const };
    const two = { field: 'fldSum', operator: 'isEmpty' as const };
    expect(bothOf(undefined, { match: 'any', items: [one] })).toEqual({ match: 'any', items: [one] });
    expect(bothOf({ match: 'all', items: [one] }, { match: 'all', items: [two] })).toEqual({ match: 'all', items: [one, two] });
    expect(bothOf({ match: 'any', items: [one] }, { match: 'all', items: [two] })).toEqual({ match: 'all', items: [{ match: 'any', items: [one] }, two] });
  });
});
describe('values of a new record', () => {
  it('come from the group and from simple conditions', () => {
    const filter = all(is('fldState', 'selA'), is('fldName', 'x', 'contains'), is('fldSum', 5), is('fldName', { actor: true }), all(is('fldName', 'inner')));
    expect(defaultsFor(table, config({ filter }), [{ fieldId: 'fldTags', value: 'selT' }])).toEqual({ fldState: 'selA', fldTags: ['selT'] });
    expect(defaultsFor(table, config({ filter: { match: 'any', items: [is('fldState', 'selA')] } }), [{ fieldId: 'fldState', value: null }])).toEqual({ fldState: null });
  });
  it('are empty where the place is empty, so that a default value does not carry the record away', () => {
    const filter = all({ fieldId: 'fldState', operator: 'isEmpty' }, { fieldId: 'fldSum', operator: 'isEmpty' }, is('fldName', null));
    expect(defaultsFor(table, config({ filter }))).toEqual({ fldState: null });
    expect(defaultsFor(table, config(), [{ fieldId: 'fldTags', value: null }])).toEqual({ fldTags: null });
  });
});
