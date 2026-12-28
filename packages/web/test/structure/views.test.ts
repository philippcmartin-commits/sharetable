import { describe, expect, it } from 'vitest';
import type { BaseDescription, FieldDescription, TableDescription, ViewConfig } from '@sharetable/shared';
import { dependentsOf } from '../../src/structure/field/dependents.ts';
import { placedFields } from '../../src/structure/field/placing.ts';
import { copyName, freeName } from '../../src/structure/freeName.ts';
import { firstChoices, missingFor, newViewConfig } from '../../src/structure/viewConfigs.ts';
import type { NewViewType } from '../../src/structure/viewConfigs.ts';
import { fieldsUsedIn, withoutGone } from '../../src/table/viewFields.ts';

const field = (id: string, type = 'text', options: object = {}, tableId = 'tblA') => ({ id, tableId, name: id.slice(3), type, options }) as unknown as FieldDescription;
const grid = (more: object = {}) => ({ type: 'grid', filter: null, sort: [], group: [], fields: [], color: null, mayReveal: false, rowHeight: 'short', ...more }) as unknown as ViewConfig;
const is = (fieldId: string) => ({ fieldId, operator: 'is', value: 'x' });
const all = (...items: unknown[]) => ({ match: 'all', items });

describe('a view and its fields', () => {
  const full = grid({ filter: all(is('fldA'), all(is('fldB'))), sort: [{ fieldId: 'fldC', direction: 'asc' }], group: [{ fieldId: 'fldD', direction: 'asc' }],
    fields: [{ fieldId: 'fldZ', hidden: false }], color: { by: 'option', fieldId: 'fldE' } });
  it('depends on what filters, sorts, groups and colours it', () => {
    expect([...fieldsUsedIn(full)].toSorted()).toEqual(['fldA', 'fldB', 'fldC', 'fldD', 'fldE']);
    expect([...fieldsUsedIn({ ...grid(), type: 'timeline', startFieldId: 'fldS', endFieldId: 'fldT' } as unknown as ViewConfig)]).toEqual(['fldS', 'fldT']);
  });
  it('loses only what is gone', () => {
    const left = withoutGone(full, [{ id: 'fldA' }, { id: 'fldD' }]);
    expect(left).toMatchObject({ filter: all(is('fldA')), sort: [], group: [{ fieldId: 'fldD' }], fields: [], color: null });
    expect(withoutGone(grid({ filter: all(all(is('fldB'))) }), [])).toMatchObject({ filter: null });
    expect(withoutGone(full, ['fldA', 'fldB', 'fldC', 'fldD', 'fldE', 'fldZ'].map((id) => ({ id })))).toEqual(full);
  });
});
describe('what uses a field', () => {
  const link = field('fldLink', 'link', { tableId: 'tblB', single: false, reverseFieldId: 'fldBack' });
  const a = { id: 'tblA', name: 'A', primaryFieldId: 'fldName', fields: [field('fldName'), field('fldPrice', 'number'), field('fldTax', 'formula', { formula: '{price} * 0.2' }),
    field('fldText', 'formula', { formula: '"{Price}"' }), link,
    field('fldParts', 'count', { linkFieldId: 'fldLink', filter: null })], views: [{ id: 'viwA', name: 'All', config: grid() },
      { id: 'viwB', name: 'By price', config: grid({ sort: [{ fieldId: 'fldPrice', direction: 'asc' }] }) }] };
  const b = { id: 'tblB', name: 'B', primaryFieldId: 'fldPart', fields: [field('fldPart', 'text', {}, 'tblB'),
    field('fldBack', 'link', { tableId: 'tblA', single: false, reverseFieldId: 'fldLink' }, 'tblB'),
    field('fldSum', 'rollup', { linkFieldId: 'fldBack', targetFieldId: 'fldPrice', filter: null }, 'tblB'), field('fldPrices', 'formula', { formula: '{Price}' }, 'tblB')], views: [] };
  const base = { tables: [a, b] } as unknown as BaseDescription;
  it('are formulas of the same table, lookups of others, and views', () => {
    const { fields, views, other } = dependentsOf(base, a.fields[1] as FieldDescription);
    expect([fields.map(({ id }) => id), views.map(({ name }) => name), other]).toEqual([['fldTax', 'fldSum'], ['By price'], null]);
    expect(fields[1]).toEqual({ id: 'fldSum', name: 'Sum', table: 'B' });
  });
  it('are for a link also those that use its other side', () => {
    const { fields, other } = dependentsOf(base, link);
    expect([fields.map(({ id }) => id), other?.id]).toEqual([['fldParts', 'fldSum'], 'fldBack']);
  });
});
describe('a new field in a view', () => {
  const table = { primaryFieldId: 'fldName', fields: ['fldName', 'fldA', 'fldB', 'fldNew'].map((id) => field(id)) } as unknown as TableDescription;
  const order = (shown: string[], fieldId: string, side: 'left' | 'right') => placedFields(table, shown.map((id) => ({ fieldId: id as never, hidden: false })), 'fldNew' as never,
    { fieldId: fieldId as never, side }).map((one) => one.fieldId);
  it('stands where it was asked for', () => {
    expect(order(['fldName', 'fldB', 'fldA'], 'fldA', 'left')).toEqual(['fldName', 'fldB', 'fldNew', 'fldA']);
    expect(order(['fldName', 'fldB', 'fldA'], 'fldB', 'right')).toEqual(['fldName', 'fldB', 'fldNew', 'fldA']);
    expect(order(['fldName', 'fldB', 'fldA'], 'fldA', 'right')).toEqual(['fldName', 'fldB', 'fldA', 'fldNew']);
    expect(order([], 'fldName', 'right')).toEqual(['fldName', 'fldNew', 'fldA', 'fldB']);
  });
});
describe('a new view', () => {
  const table = { fields: [field('fldName'), field('fldMade', 'createdTime'), field('fldWho', 'singleUser'), field('fldState', 'singleSelect'), field('fldStart', 'date'),
    field('fldEnd', 'date'), field('fldSum', 'formula', { result: 'number' })], primaryFieldId: 'fldName' } as unknown as TableDescription;
  const base = { timeZone: 'UTC', tables: [] };
  const create = (type: NewViewType, choices: object) => newViewConfig(type, { ...none, ...choices }, table);
  const none = { stack: null, start: null, end: null, cover: null };
  it('begins with the fields that fit best', () => {
    expect(firstChoices(table, base)).toEqual({ stack: 'fldState', start: 'fldStart', end: 'fldEnd', cover: null });
    expect(firstChoices({ fields: [field('fldMade', 'createdTime')] }, base)).toMatchObject({ stack: null, start: 'fldMade', end: null });
  });
  it('says what is missing', () => {
    expect([missingFor('grid', none), missingFor('gallery', none), missingFor('calendar', { ...none, start: 'fldA' })]).toEqual([null, null, null]);
    expect(['kanban', 'calendar', 'timeline'].map((type) => missingFor(type as 'kanban', none) !== null)).toEqual([true, true, true]);
    expect(create('timeline', { start: 'fldStart' })).toBeNull();
    expect(create('calendar', { start: 'fldStart' })).toMatchObject({ type: 'calendar', startFieldId: 'fldStart', endFieldId: null });
  });
  it('asks in a new form for everything that can be written', () => {
    const own = { fields: [field('fldName'), field('fldMade', 'createdTime'), field('fldSum', 'formula')].map((one) => ({ ...one, access: 'editable' })), primaryFieldId: 'fldName' } as unknown as TableDescription;
    expect(newViewConfig('form', none, own)).toMatchObject({ type: 'form', mayPrefill: false, fields: [{ fieldId: 'fldName', asked: true, required: false }] });
  });
  it('offers for stacks only what puts a record into one of them', () => {
    const links = { fields: [{ ...field('fldMany', 'link'), options: { single: false } }, { ...field('fldOne', 'link'), options: { single: true } }] } as unknown as TableDescription;
    expect(firstChoices(links, base).stack).toBe('fldOne');
  });
  it('shows a few fields on a bar, and all of them in a grid', () => {
    const visible = (type: NewViewType) => create(type, { stack: 'fldState', start: 'fldStart', end: 'fldEnd' })?.fields.filter((one) => !('hidden' in one && one.hidden)).map(({ fieldId }) => fieldId);
    expect(visible('timeline')).toEqual(['fldMade', 'fldWho', 'fldName', 'fldStart', 'fldEnd']);
    expect([visible('grid'), visible('kanban')?.includes('fldSum' as never)]).toEqual([[], true]);
  });
});
describe('a free name', () => {
  it('counts on, whatever the capitals', () => {
    expect(copyName('Status', ['Status'])).toBe('Status copy');
    expect(copyName('Status', ['status COPY', 'Status copy 2'])).toBe('Status copy 3');
    expect(freeName('Grid', [])).toBe('Grid');
  });
  it('is never longer than the server takes', () => {
    const long = 'x'.repeat(255);
    expect(copyName(long, []).length).toBeLessThanOrEqual(255);
    expect(freeName(long, [long])).toBe(`${'x'.repeat(253)} 2`);
  });
});
