import { DECIMAL_TYPES, decimalOfOthers, IMPORT_TYPES, NAMING_TYPES, precisionOf, readable, settled, suggestType, t, tCount, WritingFinder } from '@sharetable/shared';
import type { BodyInput, FieldDescription, FieldType, Id, ImportType, Separator, Writing } from '@sharetable/shared';
import { isWritable } from '../fields/fieldTypes.ts';

export const NAMING_IMPORT_TYPES: readonly ImportType[] = IMPORT_TYPES.filter((type) => NAMING_TYPES.has(type));

export interface NewColumn {
  source: number;
  name: string;
  type: ImportType;
  include: boolean;
  /** Digits after the point, if it becomes a number. */ precision?: number;
}

export interface ImportRow {
  index: number;
  values: readonly string[];
}

export interface LeftOutRow {
  values: readonly string[];
  reason: string;
}

interface PreparedRows {
  width: number;
  rows: ImportRow[];
  leftOut: LeftOutRow[];
  short: number;
  long: number;
}

export interface Target {
  column: number;
  fieldId: string;
  /** With `writing`: the values are brought into the form that the server reads. */ type?: FieldType | undefined;
  writing?: Writing | undefined;
  /** Of a field that has choices already. */ choices?: readonly string[] | undefined;
  /** Of the field. Otherwise that of the base counts. */ timeZone?: string | undefined;
}

export function suggestImportType(values: readonly string[], first: boolean, writing?: Writing, name?: string): ImportType {
  const type = suggestType(values, writing, name);
  return first && !NAMING_TYPES.has(type) ? 'text' : type;
}

/** How a column is read. `openNumber`: a number like "52.520", if only a person can say what it means. */
interface Reading { decimal: ',' | '.'; dayFirst: boolean; isDayUnclear: boolean; openNumber: string | null }
/** One entry per column of the file: how its numbers and days are written. What the column doesn't tell is taken from the others and the separator. */
export function readingsOf(data: readonly (readonly string[])[], width: number, separator: Separator): Reading[] {
  const finders = Array.from({ length: width }, () => new WritingFinder());
  for (const row of data) finders.forEach((finder, column) => { finder.add(row[column] ?? ''); });
  const others = decimalOfOthers(finders);
  return finders.map((finder) => ({ ...settled(finder.writing, separator, others), isDayUnclear: finder.isDayUnclear, openNumber: finder.openNumber }));
}

export function defaultNewColumns(data: readonly (readonly string[])[], names: readonly string[], writings: readonly Writing[] = []): NewColumn[] {
  return names.map((name, source) => {
    const values = data.map((row) => row[source] ?? '');
    const writing = writings[source] ?? { decimal: '.', dayFirst: null };
    return { source, name, type: suggestImportType(values, source === 0, writing, name), include: true, precision: precisionOf(values, writing) };
  });
}

/** The first column that is taken names each record, so its type must be one that has text of its own. */
export function fixNamingType(columns: readonly NewColumn[]): NewColumn[] {
  const first = columns.findIndex(({ include }) => include);
  if (first < 0) return columns.map((column) => ({ ...column }));
  const column = columns[first];
  if (!column || NAMING_TYPES.has(column.type)) return columns.map((one) => ({ ...one }));
  return columns.map((one, at) => (at === first ? { ...one, type: 'text' } : { ...one }));
}

function optionsFor(type: ImportType, precision: number): Record<string, unknown> {
  switch (type) {
    case 'number': return { precision };
    case 'date': return { format: 'local' };
    case 'dateTime': return { format: 'local', hour12: false, timeZone: null };
    case 'singleSelect': return { options: [] };
    default: return {};
  }
}

export function newTableFields(columns: readonly NewColumn[]): BodyInput<'createField'>[] {
  return columns.filter(({ include }) => include).map(({ name, type, precision = 0 }) => ({
    name: name.trim(),
    description: '',
    type,
    options: optionsFor(type, precision),
  }));
}

/** `most`: how many fields a new table can have. */
export function newTableProblem(tableName: string, columns: readonly NewColumn[], most = 200): string | null {
  const name = tableName.trim();
  if (name === '' || name.length > 255) return t('Enter a table name of up to 255 characters.');
  const taken = columns.filter(({ include }) => include);
  if (taken.length === 0) return t('Take at least one column.');
  if (taken.length > most) return t('A table has at most {most} fields. Take fewer columns.', { most });
  const first = taken[0];
  if (first && !NAMING_TYPES.has(first.type)) return t('The first taken column names each record. Choose a type that can name a record.');
  const seen = new Set<string>();
  for (const column of taken) {
    const columnName = column.name.trim();
    if (columnName === '' || columnName.length > 255) return t('Give every taken column a name of up to 255 characters.');
    const key = columnName.toLowerCase();
    if (seen.has(key)) return t('Two taken columns have the same name. Rename one of them.');
    seen.add(key);
  }
  return null;
}

export function offeredFields(fields: readonly FieldDescription[]): FieldDescription[] {
  return fields.filter((field) => isWritable(field));
}

function normalizeFieldName(name: string): string {
  return name.trim().toLowerCase();
}

/** Chooses fields with the same name first, ignoring case and spaces around, each field at most once. */
export function defaultMapping(csvNames: readonly string[], fields: readonly FieldDescription[]): (Id<'field'> | null)[] {
  const offered = offeredFields(fields);
  const used = new Set<string>();
  return csvNames.map((csvName) => {
    const wanted = normalizeFieldName(csvName);
    const match = offered.find((field) => !used.has(field.id) && normalizeFieldName(field.name) === wanted);
    if (!match) return null;
    used.add(match.id);
    return match.id;
  });
}

export function mappingProblem(mapping: readonly (Id<'field'> | null)[]): string | null {
  const used = new Set<string>();
  let count = 0;
  for (const id of mapping) {
    if (id === null) continue;
    count += 1;
    if (used.has(id)) return t('Each field takes only one column. Choose none for the others.');
    used.add(id);
  }
  return count === 0 ? t('Choose at least one field to import into.') : null;
}

/** What keeps an import back until somebody says what the numbers of a column mean. null: nothing. */
export function openNumberProblem(columns: readonly { source: number; name: string; type: FieldType | undefined }[], isOpen: (source: number) => boolean): string | null {
  const open = columns.find(({ source, type }) => type !== undefined && DECIMAL_TYPES.has(type) && isOpen(source));
  return open ? t('Say what the numbers in “{column}” mean. They can be read in two ways.', { column: open.name }) : null;
}

/** Digits after the sign, as the column is read now. */
export const withPrecision = (columns: readonly NewColumn[], rows: readonly ImportRow[], writings: readonly Writing[]): NewColumn[] => columns.map((column) => {
  const writing = writings[column.source];
  return column.type === 'number' && writing ? { ...column, precision: precisionOf(rows.map(({ values }) => values[column.source] ?? ''), writing) } : column;
});

export function targetsOfMapping(mapping: readonly (Id<'field'> | null)[]): Target[] {
  return mapping.flatMap((fieldId, column) => (fieldId === null ? [] : [{ column, fieldId }]));
}

export function fieldsOfRow(values: readonly string[], targets: readonly Target[]): Record<string, string> {
  return Object.fromEntries(targets.map(({ column, fieldId, type, writing }) => [fieldId, type && writing ? readable(type, values[column] ?? '', writing) : values[column] ?? '']));
}

export function pickColumns(values: readonly string[], columns: readonly number[]): string[] {
  return columns.map((column) => values[column] ?? '');
}

/** Pads rows with too few values; rows with too many values are left out and counted. */
export function prepareRows(allRows: readonly (readonly string[])[], hasHeader: boolean): PreparedRows {
  const width = allRows[0]?.length ?? 0;
  const data = hasHeader ? allRows.slice(1) : allRows;
  const rows: ImportRow[] = [];
  const leftOut: LeftOutRow[] = [];
  let short = 0;
  data.forEach((values, index) => {
    if (values.length > width) {
      leftOut.push({ values: [...values], reason: tCount(values.length, 'This row has {count} values but the file has {width} columns.', 'This row has {count} values but the file has {width} columns.', { width }) });
      return;
    }
    if (values.length < width) short += 1;
    const padded = values.length === width ? [...values] : [...values, ...Array<string>(width - values.length).fill('')];
    rows.push({ index, values: padded });
  });
  return { width, rows, leftOut, short, long: leftOut.length };
}
