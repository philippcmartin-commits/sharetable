import { describe, expect, it } from 'vitest';
import type { BaseDescription, FieldDescription, FilterGroup } from '@sharetable/shared';
import { complete, firstProblem, newCondition, operatorName, operatorsOf, problemOf, valueKind, withOperator } from '../../src/filter/conditions.ts';

const field = (id: string, type: string, options: object = {}) => ({ id, type, name: id, tableId: 'tblA', access: 'editable', options }) as unknown as FieldDescription;
const fields = {
  name: field('fldName', 'text'), state: field('fldState', 'singleSelect', { options: [] }), due: field('fldDue', 'date', { format: 'iso' }), done: field('fldDone', 'checkbox'), price: field('fldPrice', 'number', { precision: 0 }),
  stars: field('fldStars', 'rating', { max: 5 }), dues: field('fldDues', 'lookup', { linkFieldId: 'fldLink', targetFieldId: 'fldDue' }), sum: field('fldSum', 'formula', { result: 'number', format: null, timeZone: 'UTC' }), button: field('fldButton', 'button', { label: '', color: '' }),
};
const base = { timeZone: 'Europe/Berlin', tables: [{ id: 'tblA', fields: Object.values(fields) }] } as unknown as BaseDescription;
const today = { mode: 'today', timeZone: 'Europe/Berlin' } as const;

describe('a new condition', () => {
  it.each([
    ['name', { operator: 'contains' }, 'text'], ['state', { operator: 'isAnyOf' }, 'options'], ['due', { operator: 'is', value: today }, 'day'], ['done', { operator: 'is', value: true }, 'checkbox'], ['price', { operator: 'is' }, 'number'], ['stars', { operator: 'is' }, 'number'], ['sum', { operator: 'is' }, 'number'],
  ] as const)('on %s begins with what fits', (name, expected, kind) => {
    const condition = newCondition(fields[name], base);
    expect(condition).toEqual({ fieldId: fields[name].id, ...expected });
    expect(valueKind(fields[name], condition.operator, base)).toBe(kind);
  });
  it('is possible for a lookup of dates, with the words for dates, and not for a button', () => {
    expect([valueKind(fields.dues, 'gt', base), operatorName('gt', 'day'), operatorName('gt', 'number'), operatorsOf(fields.button, base)]).toEqual(['day', 'is after', '>', []]);
    expect(operatorsOf(fields.dues, base)).toContain('isWithin');
  });
});
describe('changing the operator', () => {
  it('keeps a value that still fits, and begins anew otherwise', () => {
    const condition = { fieldId: 'fldName', operator: 'contains', value: 'x' } as const;
    expect(withOperator(condition, 'doesNotContain', fields.name, base)).toEqual({ ...condition, operator: 'doesNotContain' });
    expect(withOperator(condition, 'isEmpty', fields.name, base)).toEqual({ fieldId: 'fldName', operator: 'isEmpty' });
    expect(withOperator({ fieldId: 'fldState', operator: 'isAnyOf', value: ['selA'] }, 'is', fields.state, base)).toEqual({ fieldId: 'fldState', operator: 'is' });
    expect(withOperator({ fieldId: 'fldDue', operator: 'is', value: today }, 'isWithin', fields.due, base).value).toEqual({ mode: 'thisWeek', timeZone: 'Europe/Berlin' });
  });
});
describe('a filter that is being written', () => {
  it('is used without its unfinished parts', () => {
    const done = { fieldId: 'fldName', operator: 'contains', value: 'x' } as const;
    const open = { fieldId: 'fldPrice', operator: 'gt' } as const;
    const filter: FilterGroup = { match: 'any', items: [done, open, { match: 'all', items: [open] }, { match: 'all', items: [open, done] }] };
    expect(complete(filter, base)).toEqual({ match: 'any', items: [done, { match: 'all', items: [done] }] });
    expect([complete({ match: 'all', items: [open] }, base), problemOf(open, base), problemOf(done, base)]).toEqual([null, 'Enter a number, for example 12.5.', null]);
  });
  it('takes an emptied date or number of days for what it is', () => {
    const on = (value: object) => ({ fieldId: 'fldDue', operator: 'is', value: { ...value, timeZone: 'UTC' } }) as unknown as FilterGroup['items'][number];
    const within = (days: number) => ({ fieldId: 'fldDue', operator: 'isWithin', value: { mode: 'pastDays', days, timeZone: 'UTC' } }) as FilterGroup['items'][number];
    const all = (item: FilterGroup['items'][number]): FilterGroup => ({ match: 'all', items: [item] });
    for (const item of [on({ mode: 'exactDate', date: '' }), on({ mode: 'daysAgo', days: NaN }), within(NaN), within(0)]) expect([complete(all(item), base), firstProblem(all(item), base)?.path]).toEqual([null, '0']);
    for (const item of [on({ mode: 'exactDate', date: '2026-01-31' }), on({ mode: 'daysAgo', days: 0 }), within(1)]) expect([complete(all(item), base), firstProblem(all(item), base)]).toEqual([all(item), null]);
  });
  it('says where the first thing is missing, also in a group', () => {
    const done = { fieldId: 'fldDone', operator: 'is', value: true } as const;
    const open = { fieldId: 'fldPrice', operator: 'gt' } as const;
    expect(firstProblem({ match: 'all', items: [done, { match: 'any', items: [done, open] }, open] }, base)).toEqual({ path: '1.1', message: 'Enter a number, for example 12.5.' });
    expect(firstProblem({ match: 'all', items: [{ match: 'any', items: [] }] }, base)).toEqual({ path: '0', message: 'This group is empty. Add a condition, or remove the group.' });
    expect(firstProblem({ match: 'all', items: [] }, base)).toBeNull();
  });
  it('keeps conditions on fields that this person can not see', () => {
    const hidden = { fieldId: 'fldSecret', operator: 'gt', value: 5 } as const;
    expect(complete({ match: 'all', items: [hidden] }, base)).toEqual({ match: 'all', items: [hidden] });
  });
});
