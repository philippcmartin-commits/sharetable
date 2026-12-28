import { describe, expect, it } from 'vitest';
import type { FieldDescription, Id } from '@sharetable/shared';
import { changedFields, columnsBetween, columnsOf, movedFields } from '../../src/grid/columns.ts';

const table = { primaryFieldId: 'fldName' as Id<'field'>, fields: ['fldA', 'fldName', 'fldB', 'fldNew'].map((id) => ({ id, type: 'text' }) as FieldDescription) };
const shown = [{ fieldId: 'fldB', hidden: false, width: 100 }, { fieldId: 'fldSecret', hidden: false }, { fieldId: 'fldA', hidden: true }, { fieldId: 'fldName', hidden: true }] as Parameters<typeof columnsOf>[1];
const ids = (fields: typeof shown) => fields.map(({ fieldId }) => fieldId);

describe('columns of a grid', () => {
  it('begin with the name, follow the view, and end with fields it does not know', () => {
    expect(columnsOf(table, shown).map(({ field, width, left }) => [field.id, width, left])).toEqual([['fldName', 260, 0], ['fldB', 100, 260], ['fldNew', 180, 360]]);
  });
  it('are drawn only where one can see them', () => {
    const wide = columnsOf({ primaryFieldId: null, fields: Array.from({ length: 50 }, (_, index) => ({ id: `fld${index}`, type: 'number' }) as FieldDescription) }, []);
    expect([columnsBetween(wide, 0, 300), columnsBetween(wide, 1100, 1300), columnsBetween(wide, 99_999, 100_000)]).toEqual([[0, 2], [10, 11], [49, 49]]);
    expect(columnsBetween(columnsOf(table, shown), 0, 300)).toEqual([1, 1]);
  });
  it('change without losing fields that this person can not see', () => {
    const changed = changedFields(table, shown, ['fldNew'], { width: 70 });
    expect([ids(changed), changed.at(-1)]).toEqual([['fldB', 'fldSecret', 'fldA', 'fldName', 'fldNew'], { fieldId: 'fldNew', hidden: false, width: 70 }]);
    expect(ids(movedFields(table, shown, 'fldNew', 'fldB'))).toEqual(['fldNew', 'fldB', 'fldSecret', 'fldA', 'fldName']);
    expect(ids(movedFields(table, shown, 'fldB', null))).toEqual(['fldSecret', 'fldA', 'fldName', 'fldNew', 'fldB']);
  });
});
