import { hash } from 'node:crypto';
import { AppError, decimalOfOthers, IMPORT_LIMITS, NAMING_TYPES, phrase, precisionOf, quoteNotes, settled, tableNameFromFile, TypeGuess, uniqueColumnNames, unreadableNote, WritingFinder } from '@sharetable/shared';
import type { CsvColumn, CsvFile, ImportFileChange, QuoteTrouble, Said } from '@sharetable/shared';
import { howWritten, recordsOf, rowsOf } from './read.ts';

/** Different values of a column that are looked up in the other tables, and the parts of one of them. */
const [SAMPLE, PARTS] = [500, 50];
const LONGEST_SHOWN = 200;
/** A value as a number: the same text has the same one, and it takes eight bytes however long the text is. */
export type Print = number;
const printOf = (text: string): Print => hash('sha1', text.trim(), 'buffer').readUIntBE(0, 6);

/** What a CSV file holds. Everything about it that stays in memory: some bytes for each row, never the values. */
export interface CsvLook extends Pick<CsvFile, 'table' | 'encoding' | 'separator' | 'hasHeader' | 'rows' | 'columns' | 'preview'> {
  /** What looks wrong with the file. */ notes: Said[];
  /** Of the first column, each once, in order. */ names: Float64Array;
  /** Of each column: some of its values, each as a whole and in its parts. */ samples: { whole: Print; parts: Print[] }[][];
  /** Rows with more values than a file can have columns. */ tooWide: number;
}

/** Goes through the file as often as it takes, because a file can be larger than the memory. `chosen`: what the person knows better. */
export async function lookAtCsv(path: string, filename: string, chosen: ImportFileChange): Promise<CsvLook> {
  const { hasHeader = true, ...how } = chosen;
  const { unreadable, ...written } = await howWritten(path, how);
  const { width, header, tooWide, trouble } = await widthOf(path, written);
  const names = uniqueColumnNames(hasHeader ? header : null, width);

  const finders = names.map(() => new WritingFinder());
  let rows = 0;
  for await (const some of recordsOf(path, written, hasHeader)) for (const { values } of some) {
    rows += 1;
    if (rows > IMPORT_LIMITS.rows) throw new AppError('tooLarge', phrase('At most {most} rows', { most: IMPORT_LIMITS.rows }));
    for (let at = 0; at < values.length; at += 1) finders[at]!.add(values[at]!);
  }

  const others = decimalOfOthers(finders);
  const seen = finders.map((finder, at) => {
    const writing = settled(finder.writing, written.separator, others);
    return { finder, writing, guess: new TypeGuess(writing, names[at]), precision: 0, isEmpty: true, sample: new Map<string, { whole: Print; parts: Print[] }>() };
  });
  const [preview, prints] = [[] as string[][], new Float64Array(rows)];
  let row = 0;
  for await (const some of recordsOf(path, written, hasHeader)) for (const { values } of some) {
    if (preview.length < IMPORT_LIMITS.preview) preview.push(names.map((_, at) => (values[at] ?? '').slice(0, LONGEST_SHOWN)));
    prints[row] = values[0]?.trim() ? printOf(values[0]) : -1;
    row += 1;
    for (let at = 0; at < values.length; at += 1) {
      const [column, value] = [seen[at]!, values[at]!];
      if (value.trim() === '') continue;
      column.isEmpty = false;
      column.guess.add(value);
      if (column.guess.isNumber) column.precision = Math.max(column.precision, precisionOf([value], column.writing));
      if (column.sample.size < SAMPLE && value.length <= 5000 && !column.sample.has(value)) column.sample.set(value, { whole: printOf(value), parts: value.includes(',') ? value.split(',', PARTS).map(printOf) : [] });
    }
  }
  const columns = seen.map(({ finder, writing, guess, precision, isEmpty }, source): CsvColumn => {
    const type = source === 0 && !NAMING_TYPES.has(guess.type) ? 'text' : guess.type;
    return { source, name: names[source]!, type, precision: type === 'number' ? precision : 0, ...writing, isDayUnclear: finder.isDayUnclear, isEmpty, openNumber: finder.openNumber === null ? null : { example: finder.openNumber, others } };
  });
  const notes = [...(unreadable > 0 ? [unreadableNote(unreadable)] : []), ...quoteNotes(trouble)];
  return { table: tableNameFromFile(filename), ...written, hasHeader, rows, columns, preview, notes, names: eachOnce(prints), samples: seen.map(({ sample }) => [...sample.values()]), tooWide };
}

/** Rows can be shorter than the header, and longer. Nothing of a longer one is lost: it makes the table wider. */
async function widthOf(path: string, written: Parameters<typeof rowsOf>[1]): Promise<{ width: number; header: string[]; tooWide: number; trouble: QuoteTrouble }> {
  let [width, tooWide] = [0, 0];
  let trouble: QuoteTrouble = { unclosed: null, stray: null };
  let header: string[] | null = null;
  for await (const rows of rowsOf(path, written, (found) => { trouble = found; })) for (const values of rows) {
    header ??= values.slice(0, IMPORT_LIMITS.columns);
    width = Math.max(width, Math.min(values.length, IMPORT_LIMITS.columns));
    if (values.length > IMPORT_LIMITS.columns) tooWide += 1;
  }
  return { width, header: header ?? [], tooWide, trouble };
}
function eachOnce(prints: Float64Array): Float64Array {
  prints.sort();
  let kept = 0;
  for (const print of prints) if (print >= 0 && (kept === 0 || prints[kept - 1] !== print)) { prints[kept] = print; kept += 1; }
  return prints.slice(0, kept);
}
