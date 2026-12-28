import { describe, expect, it } from 'vitest';
import type { FieldDescription, FieldType } from '@sharetable/shared';
import type { Look } from '../../src/fields/look.ts';
import { copyOf, pasted, planPaste } from '../../src/grid/blockActions.ts';
import type { Column } from '../../src/grid/columns.ts';
import { Lines } from '../../src/grid/lines.ts';
import { holdsOf, readText, sameKind } from '../../src/grid/pasteValues.ts';
import type { Known } from '../../src/table/TableData.ts';

const LOOKS: Partial<Record<FieldType, Look>> = {
  number: { as: 'number', precision: 0 }, currency: { as: 'currency', precision: 2, symbol: '€' }, percent: { as: 'percent', precision: 0 }, rating: { as: 'rating', max: 5 }, duration: { as: 'duration', format: 'h:mm' },
  date: { as: 'date', format: 'european' }, dateTime: { as: 'dateTime', format: 'european', hour12: false, timeZone: 'Europe/Berlin' }, formula: { as: 'number', precision: null },
};
const lookOf = (type: FieldType): Look => LOOKS[type] ?? { as: 'text' };
const column = (id: string, type: FieldType): Column => ({ field: { id, type, name: id, tableId: 'tblA', access: type === 'formula' ? 'readOnly' : 'editable', options: {} } as unknown as FieldDescription, width: 100, left: 0, isPrimary: false });
/** Pastes text into the first column, one value for each row. */
const paste = (type: FieldType, values: string[], look = lookOf(type)) => planPaste({ columns: [column('fldA', type)], looks: [look], mayCreate: true, at: () => null,
  lines: new Lines({ count: 0, groups: null, closed: new Set(), heights: { record: 1, group: 1 }, canAdd: true }) }, { top: 0, left: 0, bottom: 0, right: 0 }, pasted(values.join('\n'), '')).created.map(({ fldA }) => fldA);
/** Copies one value from a field and pastes it into another. */
const over = (from: FieldType, value: unknown, to: FieldType, look = lookOf(from)) => {
  const copied = JSON.parse(JSON.stringify(copyOf({ columns: [column('fldFrom', from)], looks: [look] }, [{ id: 'rec1', fields: { fldFrom: value } } as unknown as Known], { left: 0, right: 0 })));
  return planPaste({ columns: [column('fldA', to)], looks: [lookOf(to)], mayCreate: true, at: () => null, lines: new Lines({ count: 0, groups: null, closed: new Set(), heights: { record: 1, group: 1 }, canAdd: true }) },
    { top: 0, left: 0, bottom: 0, right: 0 }, pasted('', JSON.stringify(copied))).created[0]?.['fldA'];
};

describe('from one field into another of the same kind', () => {
  it.each<[FieldType, unknown, FieldType, unknown]>([
    ['number', 1234.5678, 'currency', 1234.5678], ['currency', 0.005, 'number', 0.005], ['percent', 0.12345, 'number', 0.12345], ['formula', 1 / 3, 'number', 1 / 3], ['duration', 5400, 'number', 5400],
    ['number', null, 'currency', null], ['number', 1234.5678, 'text', '1,235'],
    ['date', '2025-12-31', 'dateTime', '2025-12-31'], ['dateTime', '2025-12-31T23:30:00.000Z', 'date', '2026-01-01'],
  ])('%s %j into %s', (from, value, to, expected) => { expect(over(from, value, to)).toBe(expected); });
  it('takes the day that was on the screen for a moment that is shown without its time', () => {
    expect(over('dateTime', '2025-12-31T23:30:00.000Z', 'date', { as: 'date', format: 'local', timeZone: 'America/New_York' })).toBe('2025-12-31');
  });
  it('takes the text for several values and for options, which are other ones in another field', () => {
    expect(sameKind({ id: 'fldB', type: 'lookup', tableId: 'tblA', ...holdsOf({ as: 'number', precision: null }) }, [{ linkedRecordId: 'recA', value: 1 }, { linkedRecordId: 'recB', value: 2 }] as never, { id: 'fldA', type: 'number' })).toBeUndefined();
    expect(sameKind({ id: 'fldB', type: 'singleSelect', tableId: 'tblA', holds: null }, { id: 'selA', name: 'A', color: 'red' } as never, { id: 'fldA', type: 'singleSelect' })).toBeUndefined();
  });
});
describe('from another program', () => {
  it('looks at the whole column to see what a comma and a point mean', () => {
    expect(paste('number', ['1.234,50', '1.234', '7'])).toEqual([1234.5, 1234, 7]);
    expect(paste('number', ['1,234.50', '1,234', '-7'])).toEqual([1234.5, 1234, -7]);
    expect(paste('number', ['1.234'])).toEqual([1.234]);
    expect(paste('number', ['0,5'])).toEqual([0.5]);
  });
  it('takes signs and units around a number', () => {
    expect(paste('currency', ['1.234,50 €', '€ 3,00', '12 CHF', '-€2', '- 1'])).toEqual([1234.5, 3, 12, -2, -1]);
    expect(paste('percent', ['25,5 %', '50'])).toEqual([0.255, 0.5]);
    expect(paste('duration', ['1:30', '45m'])).toEqual([5400, 2700]);
  });
  it('leaves to the server what contradicts itself, so that it is refused and not misread', () => {
    expect(paste('number', ['1,5', '1.5', '1,234.5,6', 'soon', 'a3', '5 kg'])).toEqual(['1,5', 1.5, '1,234.5,6', 'soon', 'a3', '5 kg']);
  });
  it('reads days as the column writes them, and otherwise as the field shows them', () => {
    expect(paste('date', ['31.12.2025', '1.2.2025'])).toEqual(['2025-12-31', '2025-02-01']);
    expect(paste('date', ['12/31/2025', '01/02/2025'])).toEqual(['2025-12-31', '2025-01-02']);
    expect(paste('date', ['01/02/2025'])).toEqual(['2025-02-01']);
    expect(paste('date', ['01/02/2025'], { as: 'date', format: 'us' })).toEqual(['2025-01-02']);
    expect(paste('dateTime', ['31.12.2025 14:30'])).toEqual(['2025-12-31T14:30']);
    // No day without a year, and the time isn't thrown away silently.
    expect(paste('date', ['12.5', '31.12.2025 14:30'])).toEqual(['12.5', '31.12.2025 14:30']);
  });
  it('changes nothing for a text field', () => {
    expect(readText(' 1.234,50', column('fldA', 'text'), { as: 'text' }, { decimal: ',', dayFirst: true })).toBe(' 1.234,50');
  });
});
