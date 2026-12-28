import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FieldDescription, ReadCell } from '@sharetable/shared';
import { itemsOf, lookOf } from '../../src/fields/look.ts';

const tableId = newId('table');
const field = (type: string, options: unknown, id = newId('field')) => ({ id, tableId, name: type, description: '', type, options, access: 'editable' }) as FieldDescription;
const base = (...fields: FieldDescription[]) => ({ timeZone: 'Europe/Berlin', tables: [{ id: tableId, name: 'T', description: '', permissions: [], primaryFieldId: null, fields, views: [] }] });
const formula = (result: string, format?: unknown) => field('formula', { formula: '1', result, timeZone: 'UTC', format });

describe('how a value is drawn', () => {
  it('follows a lookup to the field it looks at, also through another lookup', () => {
    const price = field('currency', { precision: 2, symbol: '€' });
    const first = field('lookup', { linkFieldId: newId('field'), targetFieldId: price.id, filter: null });
    const second = field('lookup', { linkFieldId: newId('field'), targetFieldId: first.id, filter: null });
    expect(lookOf(second, base(price, first, second))).toEqual({ as: 'currency', precision: 2, symbol: '€' });
  });
  it('takes what the server says about a field of a table that is not open here', () => {
    const lookup = { ...field('lookup', { linkFieldId: newId('field'), targetFieldId: newId('field'), filter: null }), shows: field('percent', { precision: 1 }) } as FieldDescription;
    expect(lookOf(lookup, base(lookup))).toEqual({ as: 'percent', precision: 1 });
  });
  it('ends for lookups in a circle and for a field that the person cannot see', () => {
    const id = newId('field');
    const circle = field('lookup', { linkFieldId: newId('field'), targetFieldId: id, filter: null }, id);
    expect(lookOf(circle, base(circle))).toEqual({ as: 'text', isFound: true });
    expect(lookOf(circle, base())).toEqual({ as: 'text', isFound: true });
  });
  it('takes the format of a formula only for a result of that kind', () => {
    const money = { type: 'currency', options: { precision: 0, symbol: '$' } };
    expect(lookOf(formula('number', money), base())).toEqual({ as: 'currency', precision: 0, symbol: '$' });
    expect(lookOf(formula('text', money), base())).toEqual({ as: 'text', isFound: true });
    expect(lookOf(formula('number'), base())).toEqual({ as: 'number', precision: null });
    expect(lookOf(formula('dateTime'), base())).toEqual({ as: 'dateTime', timeZone: 'UTC', format: 'local', hour12: false });
  });
  it('uses the time zone of the base where a field has none', () => {
    expect(lookOf(field('dateTime', { format: 'iso', hour12: true, timeZone: null }), base())).toMatchObject({ timeZone: 'Europe/Berlin' });
  });
});
it('lists what is in a cell', () => {
  const [one, two] = [newId('record'), newId('record')];
  const cells: [ReadCell | undefined, unknown[]][] = [
    [undefined, []], [null, []], ['', []], [false, []], [0, [0]], ['a', ['a']], [['a', 'b'], ['a', 'b']], [{ error: 'NAN', message: 'x' }, [{ error: 'NAN', message: 'x' }]],
    [[{ linkedRecordId: one, value: [{ linkedRecordId: two, value: 5 }] }, { linkedRecordId: two, value: null }], [5]],
  ];
  for (const [cell, items] of cells) expect(itemsOf(cell)).toEqual(items);
});
