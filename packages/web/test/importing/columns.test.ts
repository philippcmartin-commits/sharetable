import { describe, expect, it } from 'vitest';
import { tableNameFromFile, uniqueColumnNames } from '@sharetable/shared';
import type { FieldDescription, FieldType, Id } from '@sharetable/shared';
import {
  defaultMapping, defaultNewColumns, fieldsOfRow, fixNamingType, mappingProblem, newTableFields,
  newTableProblem, offeredFields, openNumberProblem, pickColumns, prepareRows, readingsOf, suggestImportType,
  targetsOfMapping, withPrecision,
} from '../../src/importing/columns.ts';
import type { NewColumn } from '../../src/importing/columns.ts';

const field = (id: string, name: string, type: FieldType, access: 'editable' | 'readOnly'): FieldDescription => ({
  id: id as Id<'field'>, tableId: 'tblMain' as Id<'table'>, name, description: '', type, options: {}, access,
}) as unknown as FieldDescription;

describe('names from a file', () => {
  it.each([
    ['sales.csv', 'sales'],
    ['Q1 2026.csv', 'Q1 2026'],
    ['archive.tar.gz', 'archive.tar'],
    ['noext', 'noext'],
    ['  spaced .csv', 'spaced'],
    ['C:\\data\\orders.csv', 'orders'],
    ['.csv', '.csv'],
    ['', 'Import'],
    ['   .csv', 'Import'],
  ] as const)('table name from %j', (fileName, expected) => {
    expect(tableNameFromFile(fileName)).toBe(expected);
  });

  it('cuts a table name at 255 characters', () => {
    expect(tableNameFromFile(`${'a'.repeat(300)}.csv`)).toHaveLength(255);
  });

  it('makes unique column names', () => {
    expect(uniqueColumnNames(null, 3)).toEqual(['Column 1', 'Column 2', 'Column 3']);
    expect(uniqueColumnNames([' Name ', '', 'Name', 'name'], 4)).toEqual(['Name', 'Column 2', 'Name (2)', 'name (3)']);
    expect(uniqueColumnNames(['Column 2', ''], 2)).toEqual(['Column 2', 'Column 2 (2)']);
    expect(uniqueColumnNames(['A'], 3)).toEqual(['A', 'Column 2', 'Column 3']);
  });

  it('cuts a column name at 255 characters', () => {
    expect(uniqueColumnNames(['a'.repeat(300)], 1)[0]).toHaveLength(255);
  });
});

describe('new table columns', () => {
  it('suggests types from all values and keeps the first column a naming type', () => {
    const data = [
      ['yes', '1', 'red', '2026-01-01'],
      ['no', '2', 'blue', '2026-01-02'],
      ['yes', '3', 'red', '2026-01-03'],
      ['no', '4', 'blue', '2026-01-04'],
      ['yes', '5', 'red', '2026-01-05'],
      ['no', '6', 'blue', '2026-01-06'],
    ];
    expect(defaultNewColumns(data, ['Flag', 'Count', 'Color', 'Day'])).toEqual([
      { source: 0, name: 'Flag', type: 'text', include: true, precision: 0 },
      { source: 1, name: 'Count', type: 'number', include: true, precision: 0 },
      { source: 2, name: 'Color', type: 'singleSelect', include: true, precision: 0 },
      { source: 3, name: 'Day', type: 'date', include: true, precision: 0 },
    ]);
  });

  it('keeps checkbox and single choice for later columns', () => {
    const data = [['a', 'yes', 'red', 'red', 'red'], ['b', 'no', 'red', 'red', 'red'], ['c', 'yes', 'red', 'red', 'red']];
    expect(defaultNewColumns(data, ['A', 'Flag', 'Choice', 'Other', 'Last']).map(({ type }) => type)).toEqual([
      'text', 'checkbox', 'singleSelect', 'singleSelect', 'singleSelect',
    ]);
  });

  it('suggests a naming type for the first column', () => {
    expect(suggestImportType(['yes', 'no'], true)).toBe('text');
    expect(suggestImportType(['yes', 'no'], false)).toBe('checkbox');
    expect(suggestImportType(['1', '2', '3'], true)).toBe('number');
    expect(suggestImportType(['2026-01-01', '2026-01-02'], true)).toBe('date');
    expect(suggestImportType(['a@b.co', 'c@d.co'], true)).toBe('email');
    expect(suggestImportType(['https://a.test', 'http://b.test'], true)).toBe('url');
    expect(suggestImportType(['a'.repeat(201)], true)).toBe('longText');
  });

  it('moves the naming type when the first taken column changes', () => {
    const columns: NewColumn[] = [
      { source: 0, name: 'A', type: 'singleSelect', include: false },
      { source: 1, name: 'B', type: 'singleSelect', include: true },
      { source: 2, name: 'C', type: 'date', include: true },
    ];
    expect(fixNamingType(columns).map(({ type }) => type)).toEqual(['singleSelect', 'text', 'date']);
    expect(columns[1]?.type).toBe('singleSelect');
    expect(fixNamingType([{ source: 0, name: 'A', type: 'date', include: true }])[0]?.type).toBe('date');
    const copies = fixNamingType(columns.map((column) => ({ ...column, include: false })));
    expect(copies.map(({ type }) => type)).toEqual(['singleSelect', 'singleSelect', 'date']);
  });

  it('builds field inputs with settings for each type', () => {
    const columns: NewColumn[] = [
      { source: 0, name: ' Name ', type: 'text', include: true },
      { source: 1, name: 'Count', type: 'number', include: true },
      { source: 2, name: 'Day', type: 'date', include: true },
      { source: 3, name: 'When', type: 'dateTime', include: true },
      { source: 4, name: 'Tag', type: 'singleSelect', include: true },
      { source: 5, name: 'Off', type: 'checkbox', include: false },
      { source: 6, name: 'Notes', type: 'longText', include: true },
    ];
    expect(newTableFields(columns)).toEqual([
      { name: 'Name', description: '', type: 'text', options: {} },
      { name: 'Count', description: '', type: 'number', options: { precision: 0 } },
      { name: 'Day', description: '', type: 'date', options: { format: 'local' } },
      { name: 'When', description: '', type: 'dateTime', options: { format: 'local', hour12: false, timeZone: null } },
      { name: 'Tag', description: '', type: 'singleSelect', options: { options: [] } },
      { name: 'Notes', description: '', type: 'longText', options: {} },
    ]);
  });

  it('checks what is wrong before creating a table', () => {
    const ok: NewColumn[] = [{ source: 0, name: 'Name', type: 'text', include: true }];
    expect(newTableProblem('People', ok)).toBeNull();
    expect(newTableProblem('  ', ok)).toMatch(/table name/);
    expect(newTableProblem('People', [{ ...ok[0]!, include: false }])).toMatch(/at least one column/);
    expect(newTableProblem('People', [{ source: 0, name: 'A', type: 'checkbox', include: true }])).toMatch(/first taken column/);
    expect(newTableProblem('People', [{ ...ok[0]!, name: '   ' }])).toMatch(/name of up to 255/);
    expect(newTableProblem('People', [ok[0]!, { ...ok[0]!, source: 1 }])).toMatch(/same name/);
    const unique = Array.from({ length: 200 }, (_, at) => ({ source: at, name: `C${at}`, type: 'text' as const, include: true }));
    expect(newTableProblem('People', unique)).toBeNull();
    expect(newTableProblem('People', [...unique, { source: 200, name: 'C200', type: 'text', include: true }])).toMatch(/at most 200/);
  });
});

describe('columns for an existing table', () => {
  const fields = [
    field('fldName', ' Name ', 'text', 'editable'),
    field('fldEmail', 'E-mail', 'email', 'editable'),
    field('fldFormula', 'Count', 'formula', 'editable'),
    field('fldLocked', 'Locked', 'text', 'readOnly'),
    field('fldOther', 'Other', 'number', 'editable'),
  ];

  it('offers only fields the person may change and the server does not fill', () => {
    expect(offeredFields(fields).map(({ id }) => id)).toEqual(['fldName', 'fldEmail', 'fldOther']);
  });

  it('chooses same names first, ignoring case and spaces around, each field once', () => {
    expect(defaultMapping(['name', ' e-mail ', 'Count', 'Locked', 'Missing', 'Name', 'Other'], fields)).toEqual([
      'fldName', 'fldEmail', null, null, null, null, 'fldOther',
    ]);
  });

  it('checks the mapping', () => {
    const id = 'fldName' as Id<'field'>;
    expect(mappingProblem([id, null])).toBeNull();
    expect(mappingProblem([null, null])).toMatch(/at least one field/);
    expect(mappingProblem([id, id])).toMatch(/only one column/);
  });

  it('builds targets and row fields from a mapping', () => {
    const mapping = ['fldA' as Id<'field'>, null, 'fldB' as Id<'field'>];
    const targets = targetsOfMapping(mapping);
    expect(targets).toEqual([{ column: 0, fieldId: 'fldA' }, { column: 2, fieldId: 'fldB' }]);
    expect(fieldsOfRow(['a', 'b', 'c'], targets)).toEqual({ fldA: 'a', fldB: 'c' });
    expect(fieldsOfRow(['a'], [{ column: 5, fieldId: 'fldZ' }])).toEqual({ fldZ: '' });
    expect(pickColumns(['a', 'b', 'c'], [2, 0])).toEqual(['c', 'a']);
  });
});

describe('preparing rows', () => {
  it('pads short rows and leaves out rows with too many values', () => {
    const all = [['Name', 'Age'], ['Ann', '30'], ['Bob'], ['Cal', '40', 'extra']];
    const prepared = prepareRows(all, true);
    expect(prepared.width).toBe(2);
    expect(prepared.rows).toEqual([
      { index: 0, values: ['Ann', '30'] },
      { index: 1, values: ['Bob', ''] },
    ]);
    expect(prepared.leftOut).toEqual([
      { values: ['Cal', '40', 'extra'], reason: 'This row has 3 values but the file has 2 columns.' },
    ]);
    expect([prepared.short, prepared.long]).toEqual([1, 1]);
  });

  it('predicts row indexes when earlier rows were left out', () => {
    const all = [['Name'], ['Ann'], ['Long', 'x'], ['Dan'], ['Cal', 'y']];
    const prepared = prepareRows(all, true);
    expect(prepared.rows.map(({ index, values }) => [index, values])).toEqual([
      [0, ['Ann']], [2, ['Dan']],
    ]);
    expect(prepared.leftOut.map(({ values }) => values)).toEqual([['Long', 'x'], ['Cal', 'y']]);
    expect(prepared.long).toBe(2);
  });

  it('treats the first row as data without a header', () => {
    const all = [['Name', 'Age'], ['Ann', '30'], ['Bob']];
    const prepared = prepareRows(all, false);
    expect(prepared.rows).toEqual([
      { index: 0, values: ['Name', 'Age'] },
      { index: 1, values: ['Ann', '30'] },
      { index: 2, values: ['Bob', ''] },
    ]);
    expect(prepared.short).toBe(1);
  });

  it('handles a file with no rows', () => {
    expect(prepareRows([], true)).toEqual({ width: 0, rows: [], leftOut: [], short: 0, long: 0 });
  });
});

describe('numbers that can be read in two ways', () => {
  const data = [['a', '52.520', '1.5', '1.234.567,5'], ['b', '48.137', '2', '7']];
  it('are known by column, with a proposal from the others', () => {
    const readings = readingsOf(data.map((row) => row.slice(0, 3)), 3, ';');
    expect(readings.map(({ openNumber, decimal }) => [openNumber, decimal])).toEqual([[null, '.'], ['52.520', '.'], [null, '.']]);
    // The others contradict each other, so the separator is left as a sign.
    expect(readingsOf(data, 4, ';')[1]).toMatchObject({ openNumber: '52.520', decimal: ',' });
  });
  it('keep the import back for every kind of number, and for nothing else', () => {
    const column = (type: FieldType | undefined) => [{ source: 1, name: 'Lat', type }];
    for (const type of ['number', 'currency', 'percent', 'rating'] as const) expect(openNumberProblem(column(type), () => true)).toContain('“Lat”');
    for (const type of ['text', 'date', undefined] as const) expect(openNumberProblem(column(type), () => true)).toBeNull();
    expect(openNumberProblem(column('number'), () => false)).toBeNull();
  });
  it('show the digits that the answer gives them', () => {
    const rows = data.map((values, index) => ({ index, values }));
    const digits = (decimal: ',' | '.') => withPrecision([{ source: 1, name: 'Lat', type: 'number', include: true, precision: 7 }], rows, rows.map(() => ({ decimal, dayFirst: null })))[0]?.precision;
    expect([digits('.'), digits(',')]).toEqual([3, 0]);
  });
});
