import { describe, expect, it } from 'vitest';
import type { FieldDescription } from '@sharetable/shared';
import { cellText, copyOf, pasted, planClear, planFill, planPaste } from '../../src/grid/blockActions.ts';
import type { Copied } from '../../src/grid/blockActions.ts';
import type { Column } from '../../src/grid/columns.ts';
import { Lines } from '../../src/grid/lines.ts';
import type { Known } from '../../src/table/TableData.ts';

const field = (id: string, type = 'text', access = 'editable') => ({ id, type, name: id, tableId: 'tblA', access, options: {} }) as unknown as FieldDescription;
const columns: Column[] = [field('fldA'), field('fldB', 'number'), field('fldSum', 'formula', 'readOnly'), field('fldC')].map((one, index) => ({ field: one, width: 100, left: index * 100, isPrimary: index === 0 }));
const looks = [{ as: 'text' }, { as: 'number', precision: null }, { as: 'text' }, { as: 'text' }] as const;
const sheet = (count: number, mayCreate = true) => ({
  columns, looks, mayCreate, lines: new Lines({ count, groups: null, closed: new Set(), heights: { record: 10, group: 10 }, canAdd: true }),
  at: (place: number) => (place < count ? { id: `rec${place}`, fields: { fldA: `a${place}`, fldB: place, fldSum: 's', fldC: place === 1 ? null : `c${place}` } } as unknown as Known : null),
});
const block = (top: number, left: number, bottom = top, right = left) => ({ top, left, bottom, right });
const text = (value: string) => pasted(value, '');

describe('pasting', () => {
  it('writes from the chosen cell on, and leaves out calculated fields', () => {
    expect(planPaste(sheet(5), block(1, 1), text('7\tx\tnew\n8\ty\tother'))).toEqual({ edits: [{ id: 'rec1', fields: { fldB: 7, fldC: 'new' } }, { id: 'rec2', fields: { fldB: 8, fldC: 'other' } }], created: [], skipped: ['fldSum'], leftOut: 0 });
  });
  it('repeats one value over a whole block', () => {
    expect(planPaste(sheet(5), block(1, 0, 3, 1), text('9')).edits).toEqual([1, 2, 3].map((place) => ({ id: `rec${place}`, fields: { fldA: '9', fldB: 9 } })));
  });
  it('repeats two rows over four, but not over three', () => {
    const values = (bottom: number) => planPaste(sheet(9), block(0, 0, bottom, 0), text('x\ny')).edits.map(({ fields }) => fields['fldA']);
    expect([values(3), values(2)]).toEqual([['x', 'y', 'x', 'y'], ['x', 'y']]);
  });
  it('makes new records for rows below the last one, if the person may', () => {
    const rows = text('x\ny\nz');
    expect(planPaste(sheet(2), block(1, 0), rows)).toEqual({ edits: [{ id: 'rec1', fields: { fldA: 'x' } }], created: [{ fldA: 'y' }, { fldA: 'z' }], skipped: [], leftOut: 0 });
    // Every pasted column is said, also where a row is shorter or empty, so that no default value stands there.
    expect(planPaste(sheet(0), block(0, 0), text('x\t1\ny\nz\t')).created).toMatchObject([{ fldA: 'x', fldB: 1 }, { fldA: 'y', fldB: null }, { fldA: 'z', fldB: '' }]);
    // And says how many are missing if they may not.
    expect(planPaste(sheet(2, false), block(1, 0), rows)).toMatchObject({ created: [], leftOut: 2 });
    expect(planPaste(sheet(0), block(0, 0), text('x\ny')).created).toEqual([{ fldA: 'x' }, { fldA: 'y' }]);
  });
  it('ignores columns that are missing in a shorter row and those beyond the last field', () => {
    expect(planPaste(sheet(5), block(0, 0), text('x\t1\ny')).edits).toEqual([{ id: 'rec0', fields: { fldA: 'x', fldB: 1 } }, { id: 'rec1', fields: { fldA: 'y' } }]);
    expect(planPaste(sheet(5), block(0, 3), text('x\ty\tz')).edits).toEqual([{ id: 'rec0', fields: { fldC: 'x' } }]);
  });
  it('keeps the value itself between equal kinds of fields, and takes the text for others', () => {
    const { at } = sheet(5);
    const copied: Copied = JSON.parse(JSON.stringify(copyOf(sheet(5), [at(3) as Known], { left: 0, right: 1 })));
    expect([copied.text, copied.rows]).toEqual([[['a3', '3']], [['a3', 3]]]);
    const whole = pasted('ignored', JSON.stringify(copied));
    expect(planPaste(sheet(5), block(0, 0), whole).edits).toEqual([{ id: 'rec0', fields: { fldA: 'a3', fldB: 3 } }]);
    expect(planPaste(sheet(5), block(0, 1), whole).edits).toEqual([{ id: 'rec0', fields: { fldB: 'a3' } }]);
  });
  it('does nothing without text, as when a picture was copied', () => {
    expect([text(''), text('\r\n').rows]).toEqual([{ rows: [], from: null }, [['']]]);
  });
  it('takes the text when the cells of another program only look like ours', () => {
    for (const own of ['{"rows": 5}', 'not json', '[]', '{"fields": [], "rows": [], "text": []}']) expect(pasted('a\tb', own)).toEqual({ rows: [['a', 'b']], from: null });
  });
});
describe('filling and clearing', () => {
  it('goes on with the rows of the source, down and up', () => {
    const fill = (top: number, bottom: number) => planFill(sheet(9), block(3, 0, 4, 0), block(top, 0, bottom, 0)).edits.map(({ id, fields }) => `${id} ${fields['fldA']}`);
    expect(fill(3, 7)).toEqual(['rec5 a3', 'rec6 a4', 'rec7 a3']);
    expect(fill(0, 4)).toEqual(['rec2 a4', 'rec1 a3', 'rec0 a4']);
  });
  it('clears only what is filled and may be changed', () => {
    expect(planClear(sheet(3), block(0, 2, 1, 3)).edits).toEqual([{ id: 'rec0', fields: { fldC: null } }]);
  });
});
describe('text of a cell', () => {
  it('puts entries with a comma in quotes', () => {
    expect(cellText([{ id: 'selA', name: 'Red, dark', color: 'red' }, { id: 'selB', name: 'Say "x"', color: 'red' }, { id: 'selC', name: 'Blue', color: 'blue' }], { as: 'option' })).toBe('"Red, dark", "Say ""x""", Blue');
    expect([cellText(null, { as: 'text' }), cellText('a, b', { as: 'text' })]).toEqual(['', 'a, b']);
  });
});
