import type { CsvFile } from '@sharetable/shared';

type Column = CsvFile['columns'][number];
/** A file as the server describes it: one text column for each name, changed by what a test needs. */
export function csvFile(file: number, table: string, columns: readonly (string | (Partial<Column> & { name: string }))[], more: Partial<CsvFile> = {}): CsvFile {
  return {
    kind: 'csv', file, filename: `${table}.csv`, size: 100 + file, table, encoding: 'utf8', separator: ',', hasHeader: true, rows: 2, preview: [], notes: [],
    columns: columns.map((column, source) => ({ source, type: 'text', precision: 0, decimal: '.', dayFirst: true, isDayUnclear: false, isEmpty: false, openNumber: null, ...(typeof column === 'string' ? { name: column } : column) })), ...more,
  };
}
