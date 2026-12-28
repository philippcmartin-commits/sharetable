import { describe, expect, it } from 'vitest';
import { bothWays, dayQuestions, editsOf, linkOffers, meaningsOf, numberQuestions, offerText, placeIn, previewColumns, sheetProblem, sheetsOf, startProblem, tablesToSend } from '../../src/movingIn/files/sheets.ts';
import type { AllChanges, FileChanges } from '../../src/movingIn/files/sheets.ts';
import { csvFile } from './csvFiles.ts';

const changed = (width: number, more: Partial<FileChanges>): FileChanges => ({ width, table: null, columns: {}, days: {}, decimals: {}, links: [], ...more });
const customers = csvFile(1, 'Customers', ['Name', 'City']);
const orders = csvFile(2, 'Orders', ['Order', 'Customer', { name: 'Due', type: 'date', isDayUnclear: true, dayFirst: false }, { name: 'Price', type: 'number', precision: 2, decimal: ',' }], {
  preview: [['1', 'A', '', '1,50'], ['2', 'B', '05/05/2026', '2,25'], ['3', 'C', '03/04/2026', '3']],
});
const link = { file: 2, column: 1, toFile: 1, values: 215, found: 212 };
const both = (changes: AllChanges = {}) => sheetsOf([customers, orders], changes);

describe('files as tables', () => {
  it('gives two files of the same name different ones, and leaves a name alone that somebody wrote', () => {
    const files = [csvFile(1, 'Data', ['A']), csvFile(2, 'data', ['A']), csvFile(3, 'Data', ['A'])];
    expect(sheetsOf(files, {}).map(({ table }) => table)).toEqual(['Data', 'data 2', 'Data 3']);
    expect(sheetsOf(files, { 2: changed(1, { table: 'Data' }) }).map(({ table }) => table)).toEqual(['Data 2', 'Data', 'Data 3']);
  });
  it('leaves out a column without a name or a value, but never the first', () => {
    const file = csvFile(1, 'Data', [{ name: 'Column 1', isEmpty: true }, { name: 'Empty', isEmpty: true }, { name: 'Column 3', isEmpty: true }]);
    expect(sheetsOf([file], {})[0]?.columns.map(({ include }) => include)).toEqual([true, true, false]);
  });
  it('keeps only what differs from the guess', () => {
    const [sheet] = sheetsOf([customers], {});
    expect(editsOf(customers, sheet!.columns)).toEqual({});
    const next = sheet!.columns.map((column) => (column.source === 1 ? { ...column, name: 'Town', include: false } : column));
    expect(editsOf(customers, next)).toEqual({ 1: { name: 'Town', include: false } });
    expect(sheetsOf([customers], { 1: changed(2, { columns: editsOf(customers, next) }) })[0]?.columns).toEqual(next);
  });
  it('forgets changes to columns when the file has another number of them, but not the name of the table', () => {
    const [sheet] = sheetsOf([customers], { 1: changed(3, { table: 'People', columns: { 1: { name: 'Town' } }, links: [1] }) });
    expect([sheet?.table, sheet?.columns[1]?.name, sheet?.changes.links]).toEqual(['People', 'City', []]);
  });
});
describe('links between files', () => {
  it('are offered with their numbers and taken only by a yes', () => {
    const [offer] = linkOffers(both(), [link]);
    expect([offer?.heading, offer?.isTaken]).toEqual(['Customer', false]);
    expect(offerText(offer!)).toBe('212 of 215 names are in Customers. The other 3 aren’t linked, and the report names them.');
    expect(linkOffers(both({ 2: changed(4, { links: [1] }) }), [link])[0]?.isTaken).toBe(true);
  });
  it.each([[1, 1, 'Its one name is in Customers.'], [3, 3, 'All 3 names are in Customers.'], [3, 2, '2 of 3 names are in Customers. The other one isn’t linked, and the report names it.']])('%i names, %i found', (values, found, text) => {
    expect(offerText({ values, found, to: both()[0]! })).toBe(text);
  });
  it('are gone when a side is gone, left out or names the records', () => {
    expect(linkOffers(sheetsOf([orders], {}), [link])).toEqual([]);
    expect(linkOffers(both({ 2: changed(4, { columns: { 1: { include: false } } }) }), [link])).toEqual([]);
    expect(linkOffers(both({ 2: changed(4, { columns: { 0: { include: false } } }) }), [link])).toEqual([]);
    // The numbers are about the first column of the other file.
    expect(linkOffers(both({ 1: changed(2, { columns: { 0: { include: false } } }) }), [link])).toEqual([]);
  });
});
describe('days that can be read in two ways', () => {
  it('are asked with a value of the file that has two meanings', () => {
    expect(dayQuestions(both())).toEqual([{ file: 2, source: 2, heading: 'Due', table: 'Orders', example: '03/04/2026', answer: null }]);
    expect(dayQuestions(both({ 2: changed(4, { columns: { 2: { type: 'text' } } }) }))).toEqual([]);
    expect(dayQuestions(both({ 2: changed(4, { columns: { 2: { include: false } } }) }))).toEqual([]);
  });
  it.each(['05/05/2026', '13/04/2026', '04/13/2026', '2026-03-04', '03/04/20261', '00/04/2026', ''])('%j has one meaning or none', (value) => { expect(bothWays(value)).toBeNull(); });
  it('names both days', () => {
    const { dayFirst, monthFirst } = meaningsOf('03/04/2026');
    expect(dayFirst).toMatch(/3.*April|April.*3/);
    expect(monthFirst).toMatch(/4.*March|March.*4/);
  });
  it('stand in the preview as they are in the file until somebody answers', () => {
    const types = (days: FileChanges['days']) => previewColumns(both({ 2: changed(4, { days }) })[1]!).map(({ type }) => type);
    expect(types({})).toEqual(['text', 'text', 'text', 'number']);
    expect(types({ 2: false })).toEqual(['text', 'text', 'date', 'number']);
  });
});
describe('numbers that can be read in two ways', () => {
  const places = csvFile(3, 'Places', ['Name', { name: 'Lat', type: 'number', decimal: ',', openNumber: { example: '52.520', others: '.' } }], { preview: [['A', '52.520']] });
  const sheets = (more: Partial<FileChanges> = {}) => sheetsOf([places], { 3: changed(2, more) });
  it('are asked and keep the start back, and the other columns are no answer', () => {
    expect(numberQuestions(sheets())).toEqual([{ file: 3, source: 1, heading: 'Lat', table: 'Places', example: '52.520', others: '.', answer: null }]);
    expect(startProblem(sheets(), false)).toBe('Say what the numbers mean first.');
    expect(previewColumns(sheets()[0]!)[1]?.type).toBe('text');
    for (const type of ['text', 'singleSelect'] as const) expect(startProblem(sheets({ columns: { 1: { type } } }), false)).toBeNull();
    expect(startProblem(sheets({ columns: { 1: { include: false } } }), false)).toBeNull();
  });
  it.each([',', '.'] as const)('are sent as somebody said: %s', (decimal) => {
    const answered = sheets({ decimals: { 1: decimal } });
    expect(startProblem(answered, false)).toBeNull();
    expect(previewColumns(answered[0]!)[1]?.type).toBe('number');
    // The server counts the digits, because its own count was for its own guess.
    expect(tablesToSend(answered, [])[0]?.columns[1]).toMatchObject({ type: 'number', decimal, precision: 0 });
  });
});
describe('the start', () => {
  it('waits for files, names and days, in this order', () => {
    expect(startProblem([], true)).toContain('Not every file is here');
    expect(startProblem([], false)).toBe('Choose at least one file first.');
    const same = both({ 1: changed(2, { table: 'orders ' }), 2: changed(4, { table: 'Orders' }) });
    expect(sheetProblem(same[0]!, same)).toBe('Another table has the same name. Rename one of them.');
    expect(startProblem(same, false)).toContain('“orders ”: Another table');
    expect(startProblem(both(), false)).toBe('Say which part of the dates is the day first.');
    expect(startProblem(both({ 2: changed(4, { days: { 2: true } }) }), false)).toBeNull();
    expect(startProblem(sheetsOf([csvFile(1, 'Nothing', [])], {}), false)).toContain('There is nothing in this file.');
  });
  it('takes 500 columns and not one more', () => {
    const wide = (count: number) => sheetsOf([csvFile(1, 'Wide', Array.from({ length: count }, (_, at) => `H${at}`))], {});
    expect([startProblem(wide(500), false), startProblem(wide(501), false)]).toEqual([null, expect.stringContaining('at most 500 fields')]);
  });
  it('sends what was chosen: names, days, links, digits, and nothing of what stays behind', () => {
    const sent = tablesToSend(both({ 1: changed(2, { table: ' People ', columns: { 1: { include: false } } }), 2: changed(4, { days: { 2: true }, links: [1], columns: { 0: { type: 'number' } } }) }), [link]);
    expect(sent[0]).toMatchObject({ file: 1, name: 'People', columns: [{ source: 0, name: 'Name', linkTo: null }] });
    expect(sent[0]?.columns).toHaveLength(1);
    expect(sent[1]?.columns).toEqual([
      { source: 0, name: 'Order', type: 'number', precision: 0, decimal: '.', dayFirst: true, linkTo: null },
      { source: 1, name: 'Customer', type: 'text', precision: 0, decimal: '.', dayFirst: true, linkTo: 1 },
      { source: 2, name: 'Due', type: 'date', precision: 0, decimal: '.', dayFirst: true, linkTo: null },
      { source: 3, name: 'Price', type: 'number', precision: 2, decimal: ',', dayFirst: true, linkTo: null },
    ]);
    expect(placeIn(['tables', 1, 'columns', 1, 'name'], sent)).toBe('“Orders / Customer”');
    expect(placeIn(['tables', 0], sent)).toBe('“People”');
    expect(placeIn(['name'], sent)).toBeNull();
  });
});
