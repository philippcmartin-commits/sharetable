import type { LeftOutRow } from './columns.ts';

const GUARD = /^[=+\-@\t]/;
/** Ordinary numbers keep their sign; a spreadsheet would read a guard as a formula. */
const SILENT_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/** A cell a spreadsheet can't run as a formula. */
export function safeCell(value: string): string {
  return GUARD.test(value) && !SILENT_NUMBER.test(value) ? `'${value}` : value;
}

export function csvLine(cells: readonly string[]): string {
  return cells.map((cell) => {
    const safe = safeCell(cell);
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  }).join(',');
}

/** The left-out rows with one more column that says why, as CSV. */
export function reportCsv(columnNames: readonly string[], rows: readonly LeftOutRow[]): string {
  const lines = [csvLine([...columnNames, 'Reason'])]; // no text: a file is the same in every language
  for (const row of rows) lines.push(csvLine([...row.values, row.reason]));
  return `${lines.join('\n')}\n`;
}
