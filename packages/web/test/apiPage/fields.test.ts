import { describe, expect, it } from 'vitest';
import type { FieldDescription, Id } from '@sharetable/shared';
import { fieldRows, looksLike, writableInExamples, writeValue } from '../../src/apiPage/fields.ts';

const field = (more: Partial<FieldDescription> = {}): FieldDescription =>
  ({ id: 'fld0123456789abcd' as Id<'field'>, tableId: 'tbl0123456789abcd' as Id<'table'>, name: 'Name', description: '', type: 'text', options: {}, access: 'editable', ...more }) as FieldDescription;

describe('fieldRows', () => {
  it('says who can write the field and what a value looks like', () => {
    const rows = fieldRows([
      field(),
      field({ id: 'fld22222222222222' as Id<'field'>, name: 'Answer', type: 'formula', options: { formula: '1 + 1', result: 'number', timeZone: 'UTC' }, access: 'readOnly' }),
    ]);
    expect(rows[0]).toEqual({ name: 'Name', id: 'fld0123456789abcd', label: 'Text', isWritable: true, looksLike: '"Example"' });
    expect(rows[1]).toEqual({ name: 'Answer', id: 'fld22222222222222', label: 'Formula', isWritable: false, looksLike: '0' });
  });
});

describe('the example values', () => {
  it('come from the options of the field itself', () => {
    const select = field({
      type: 'singleSelect',
      options: { options: [{ id: 'opt0123456789abcd' as Id<'option'>, name: 'Open', color: 'red' }, { id: 'opt1123456789abcd' as Id<'option'>, name: 'Done', color: 'green' }] },
    });
    expect(looksLike(select)).toEqual({ id: 'opt0123456789abcd', name: 'Open', color: 'red' });
    expect(writeValue(select)).toEqual({ name: 'Open' });
  });
  it('leaves links, files and read-only fields out of the writes', () => {
    expect(writableInExamples(field())).toBe(true);
    expect(writableInExamples(field({ type: 'link', options: { tableId: 'tbl0123456789abcd' as Id<'table'>, single: false, side: 'from', reverseFieldId: null } }))).toBe(false);
    expect(writableInExamples(field({ type: 'attachment' }))).toBe(false);
    expect(writableInExamples(field({ access: 'readOnly' }))).toBe(false);
    expect(writableInExamples(field({ type: 'autonumber', access: 'readOnly' }))).toBe(false);
  });
});
