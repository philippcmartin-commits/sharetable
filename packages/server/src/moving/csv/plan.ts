import { AppError, NAMING_TYPES, phrase } from '@sharetable/shared';
import type { CsvColumn, ImportTable } from '@sharetable/shared';
import type { CsvLook } from './look.ts';

export interface CsvSource { file: number; filename: string; path: string; look: CsvLook }
export interface TablePlan extends ImportTable { source: CsvSource; /** Columns that stay text because nobody was asked what their numbers or days mean. */ unasked: ReadonlySet<number> }

const needsAnswer = ({ type, openNumber, isDayUnclear }: CsvColumn): boolean => (type === 'number' ? openNumber !== null : (type === 'date' || type === 'dateTime') && isDayUnclear);
/** Which column becomes what: as the person said, or as it was guessed. Refuses what can't be done, before anything is started. */
export function planTables(sources: readonly CsvSource[], wanted: readonly ImportTable[] | undefined): TablePlan[] {
  const unasked = new Map<number, Set<number>>();
  const tables = wanted ?? sources.flatMap(({ file, look }) => {
    // Every row ends with a separator in some files. That is no column.
    // no text
    const columns = look.columns.filter(({ source, name, isEmpty }) => source === 0 || !isEmpty || (look.hasHeader && name !== `Column ${source + 1}`));
    const unclear = new Set(columns.filter(needsAnswer).map(({ source }) => source));
    unasked.set(file, unclear);
    return columns.length === 0 ? [] : [{ file, name: look.table, columns: columns.map(({ source, name, type, precision, decimal, dayFirst }) =>
      ({ source, name, type: unclear.has(source) ? 'text' as const : type, precision, decimal, dayFirst, linkTo: null })) }];
  });
  if (tables.length === 0) throw new AppError('invalidRequest', 'There is nothing in these files');
  return tables.map((table, at) => {
    const source = sources.find(({ file }) => file === table.file);
    if (!source) throw new AppError('invalidRequest', 'This import has no such file', { path: ['tables', at, 'file'] });
    for (const [index, { source: column, type, linkTo }] of table.columns.entries()) {
      const refuse = (message: string, key: string): never => { throw new AppError('invalidRequest', message, { path: ['tables', at, 'columns', index, key] }); };
      if (column >= source.look.columns.length) refuse(phrase('The file has no such column'), 'source');
      if (index === 0 && (linkTo !== null || !NAMING_TYPES.has(type))) refuse(phrase('The first column names the records, so it can be no link and not of this type'), linkTo === null ? 'type' : 'linkTo');
      if (linkTo !== null && (linkTo === table.file || !tables.some(({ file }) => file === linkTo))) refuse(phrase('A link leads to another file of this import'), 'linkTo');
    }
    return { ...table, source, unasked: unasked.get(table.file) ?? new Set() };
  });
}
