import { IMPORT_LIMITS, locale, t, tCount } from '@sharetable/shared';
import type { BodyInput, CsvFile, OfferedLink, Writing } from '@sharetable/shared';
import { fixNamingType, newTableProblem } from '../../importing/columns.ts';
import type { NewColumn } from '../../importing/columns.ts';
import { freeName } from '../../structure/freeName.ts';

type Edit = Partial<Pick<NewColumn, 'name' | 'type' | 'include'>>;
/** Only what a person has changed, by the column of the file. So a file can be read in another way and keeps it. */
export interface FileChanges {
  /** How many columns the file had. With another number none of the changes belongs anywhere. */ width: number;
  /** null: as it was guessed. */ table: string | null; columns: Readonly<Record<number, Edit>>;
  /** Whether the day stands first, where only a person can say it. */ days: Readonly<Record<number, boolean>>;
  /** The sign before decimals, where only a person can say it. */ decimals: Readonly<Record<number, ',' | '.'>>;
  /** Columns that become the offered link. */ links: readonly number[];
}
export type AllChanges = Readonly<Record<number, FileChanges>>;
/** A file as it will be moved in. */
export interface Sheet { file: CsvFile; table: string; columns: NewColumn[]; changes: FileChanges }

const unchanged = ({ columns: { length: width } }: CsvFile): FileChanges => ({ width, table: null, columns: {}, days: {}, decimals: {}, links: [] });
/** Every row ends with a separator in some files. That is no column. */
const guessed = ({ columns, hasHeader }: CsvFile): NewColumn[] => columns.map(({ source, name, type, precision, isEmpty }) =>
  // no text: the server gives this name to a column without one.
  ({ source, name, type, precision, include: source === 0 || !isEmpty || (hasHeader && name !== `Column ${source + 1}`) }));

/** Two files with the same name become two tables with different ones, unless somebody says otherwise. */
export function sheetsOf(files: readonly CsvFile[], all: AllChanges): Sheet[] {
  const current = files.map((file) => { const kept = all[file.file]; return { file, changes: kept?.width === file.columns.length ? kept : { ...unchanged(file), table: kept?.table ?? null } }; });
  const taken = current.flatMap(({ changes }) => (changes.table === null ? [] : [changes.table.trim()]));
  return current.map(({ file, changes }) => {
    const table = changes.table ?? freeName(file.table, taken);
    if (changes.table === null) taken.push(table);
    return { file, table, changes, columns: fixNamingType(guessed(file).map((column) => ({ ...column, ...changes.columns[column.source] }))) };
  });
}
/** What differs from the guess now. */
export function editsOf(file: CsvFile, columns: readonly NewColumn[]): FileChanges['columns'] {
  const before = guessed(file);
  return Object.fromEntries(columns.flatMap(({ source, name, type, include }, at) => {
    const guess = before[at];
    if (!guess) return [];
    const edit: Edit = { ...(name === guess.name ? {} : { name }), ...(type === guess.type ? {} : { type }), ...(include === guess.include ? {} : { include }) };
    return Object.keys(edit).length === 0 ? [] : [[source, edit]];
  }));
}

/** An offered link that is still possible after what was changed. `isTaken`: somebody said yes. */
export interface LinkOffer extends OfferedLink { from: Sheet; to: Sheet; heading: string; isTaken: boolean }
const firstTaken = ({ columns }: Sheet): number | null => columns.find(({ include }) => include)?.source ?? null;
export function linkOffers(sheets: readonly Sheet[], links: readonly OfferedLink[]): LinkOffer[] {
  return links.flatMap((link) => {
    const [from, to] = [link.file, link.toFile].map((file) => sheets.find((one) => one.file.file === file));
    const column = from?.columns.find(({ source }) => source === link.column);
    // The numbers are about the first column of the other file, so its records have to be named by that. And a link can't name records itself.
    if (!from || !to || !column?.include || firstTaken(from) === link.column || firstTaken(to) !== 0) return [];
    return [{ ...link, from, to, heading: column.name, isTaken: from.changes.links.includes(link.column) }];
  });
}
export function offerText({ values, found, to }: Pick<LinkOffer, 'values' | 'found' | 'to'>): string {
  if (found === values) return tCount(values, 'Its one name is in {table}.', 'All {count} names are in {table}.', { table: to.table });
  const rest = values - found;
  const others = tCount(rest, 'The other one isn’t linked, and the report names it.', 'The other {count} aren’t linked, and the report names them.');
  return `${tCount(found, '{count} of {all} names are in {table}.', '{count} of {all} names are in {table}.', { all: values, table: to.table })} ${others}`;
}

/** A column with days like 03/04/2026, where nothing tells which part is the day. */
export interface DayQuestion { file: number; source: number; heading: string; table: string; /** From the file, if the first rows have one. */ example: string | null; answer: boolean | null }
export function dayQuestions(sheets: readonly Sheet[]): DayQuestion[] {
  return sheets.flatMap(({ file, table, columns, changes }) => columns.flatMap(({ source, name, type, include }) => {
    if (!include || (type !== 'date' && type !== 'dateTime') || !file.columns[source]?.isDayUnclear) return [];
    const example = file.preview.map((row) => row[source]?.trim() ?? '').find((value) => bothWays(value) !== null) ?? null;
    return [{ file: file.file, source, heading: name, table, example, answer: changes.days[source] ?? null }];
  }));
}
/** A column with numbers like 52.520, where nothing tells whether that is a bit more than 52 or more than 52 thousand. */
export interface NumberQuestion { file: number; source: number; heading: string; table: string; example: string; /** The sign in the other columns, if they agree. No answer. */ others: ',' | '.' | null; answer: ',' | '.' | null }
export function numberQuestions(sheets: readonly Sheet[]): NumberQuestion[] {
  return sheets.flatMap(({ file, table, columns, changes }) => columns.flatMap(({ source, name, type, include }) => {
    const open = file.columns[source]?.openNumber;
    return include && type === 'number' && open ? [{ file: file.file, source, heading: name, table, ...open, answer: changes.decimals[source] ?? null }] : [];
  }));
}
const ANY_DAY = '03/04/2026';
const long = new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeZone: 'UTC' });
/** Both days that a value can mean. null: it only has one meaning, or it is no such day. */
export function bothWays(value: string): { dayFirst: string; monthFirst: string } | null {
  const [, one, other, year] = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)/.exec(value) ?? [];
  const [a, b] = [Number(one), Number(other)];
  if (!year || a === b || a < 1 || b < 1 || a > 12 || b > 12) return null;
  const at = (month: number, day: number): string => long.format(Date.UTC(Number(year), month - 1, day));
  return { dayFirst: at(b, a), monthFirst: at(a, b) };
}
export const meaningsOf = (example: string | null): { value: string; dayFirst: string; monthFirst: string } => {
  const value = example ?? ANY_DAY;
  return { value, ...(bothWays(value) ?? { dayFirst: t('Day first'), monthFirst: t('Month first') }) };
};

/** How each column is read, by its number in the file. Without an answer the guess counts. */
export const writingsIn = ({ file, changes }: Sheet): Writing[] => file.columns.map(({ source, decimal, dayFirst, isDayUnclear, openNumber }) =>
  ({ decimal: (openNumber ? changes.decimals[source] : undefined) ?? decimal, dayFirst: (isDayUnclear ? changes.days[source] : undefined) ?? dayFirst }));

/** The columns as the preview shows them. A day or number that nobody has explained yet stands there as it is in the file, not as a guess. */
export function previewColumns(sheet: Sheet): NewColumn[] {
  const open = new Set([...dayQuestions([sheet]), ...numberQuestions([sheet])].filter(({ answer }) => answer === null).map(({ source }) => source));
  return sheet.columns.filter(({ include }) => include).map((column) => (open.has(column.source) ? { ...column, type: 'text' } : column));
}

/** What is wrong with one table. null: nothing. */
export function sheetProblem(sheet: Sheet, sheets: readonly Sheet[]): string | null {
  if (sheet.columns.length === 0) return t('There is nothing in this file. Leave it out.');
  const name = sheet.table.trim().toLowerCase();
  if (name !== '' && sheets.some((one) => one !== sheet && one.table.trim().toLowerCase() === name)) return t('Another table has the same name. Rename one of them.');
  return newTableProblem(sheet.table, sheet.columns, IMPORT_LIMITS.columns);
}
/** What keeps the start back, in the order of the page. null: nothing. */
export function startProblem(sheets: readonly Sheet[], isSending: boolean): string | null {
  if (isSending) return t('Not every file is here yet. Wait for the others, or take them off the list.');
  if (sheets.length === 0) return t('Choose at least one file first.');
  const wrong = sheets.find((one) => sheetProblem(one, sheets) !== null);
  if (wrong) return t('“{table}”: {problem}', { table: wrong.table, problem: sheetProblem(wrong, sheets) ?? '' });
  const open = dayQuestions(sheets).filter(({ answer }) => answer === null).length;
  if (open > 0) return tCount(open, 'Say which part of the dates is the day first.', 'Say which part of the dates is the day first, for {count} columns.');
  const numbers = numberQuestions(sheets).filter(({ answer }) => answer === null).length;
  return numbers === 0 ? null : tCount(numbers, 'Say what the numbers mean first.', 'Say what the numbers mean first, for {count} columns.');
}

type Tables = NonNullable<BodyInput<'startImport'>['tables']>;
export function tablesToSend(sheets: readonly Sheet[], links: readonly OfferedLink[]): Tables {
  const taken = linkOffers(sheets, links).filter(({ isTaken }) => isTaken);
  return sheets.map((sheet) => {
    const { file, table, columns } = sheet;
    const writings = writingsIn(sheet);
    return {
      file: file.file, name: table.trim(), columns: columns.filter(({ include }) => include).map(({ source, name, type, precision = 0 }) => {
        const { decimal, dayFirst } = writings[source] ?? { decimal: null, dayFirst: null };
        // The server shows more if there are more. What it has counted already was with its own guess for the sign.
        const digits = type === 'number' && !file.columns[source]?.openNumber ? precision : 0;
        return { source, name: name.trim(), type, precision: digits, decimal: decimal ?? '.', dayFirst: dayFirst ?? true, linkTo: taken.find((link) => link.file === file.file && link.column === source)?.toFile ?? null };
      }),
    };
  });
}
/** Where the server found something wrong with what was sent, in words. */
export function placeIn(path: readonly (string | number)[], sent: Tables): string | null {
  const [tables, at, columns, index] = path;
  const table = tables === 'tables' && typeof at === 'number' ? sent[at] : undefined;
  if (!table) return null;
  const column = columns === 'columns' && typeof index === 'number' ? table.columns[index] : undefined;
  return column ? t('“{table} / {column}”', { table: table.name, column: column.name }) : t('“{table}”', { table: table.name });
}
