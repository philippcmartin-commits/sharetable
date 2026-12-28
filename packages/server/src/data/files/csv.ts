import type { ExportSeparator } from '@sharetable/shared';

/**
 * Where a cell begins inside of a text: in programs that part cells by another sign than this file, such as Excel on a German Windows, the quotes of
 * this file mean nothing in the middle of a line. A list ("- milk") after a line break stays as it is, unless it has what a harmful formula needs.
 */
const inside = (signs: string): RegExp => {
  // Written twice in this file, a quote opens and closes nothing there, and the cell goes on behind it.
  const start = String.raw`([${signs}](?:[^\S\t\r\n]|")*|[\r\n](?:[^\S\r\n]|")*(?![+-] [^\r\n(|!]*(?:[\r\n]|$)))(?=[=+\-@＝＋－＠])`;
  return new RegExp(`${start}${String.raw`(?!\s*[-+]?\d+([.,]\d+)*%?[\s"]*(?:[${signs}\r\n]|$))`}`, 'g');
};
/** A comma in a file with commas needs no mark: whoever reads it knows the quotes. In others it may begin a cell, as in "1, -2". */
const INSIDE: Record<ExportSeparator, RegExp> = { ',': inside(';\\t'), ';': inside(',;\\t') };
/** A number, also as it is shown: "-1.234,50 €". A program that runs it gets the same number, so it needs no apostrophe. */
const AMOUNT = /^\s*[-+]?\p{Sc}?\s?\d[\d.,’\s]*(?:(?:%|\p{Sc})\s*)?$/u;
/**
 * One line of a CSV file. Spreadsheet programs run a cell that starts with = + - @ as a formula, so with `mark` such texts
 * get an apostrophe in front, also with the wide signs of Asian keyboards. Numbers stay numbers, also negative ones.
 */
export function csvLine(cells: readonly string[], mark: boolean, separator: ExportSeparator = ','): string {
  return `${cells.map((cell) => {
    const starts = mark && /^\s*[=+\-@\t\r＝＋－＠]/.test(cell) && !AMOUNT.test(cell);
    const safe = `${starts ? "'" : ''}${mark ? cell.replace(INSIDE[separator], "$1'") : cell}`;
    return /[",\r\n;]/.test(safe) || /^\s|\s$/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  }).join(separator)}\r\n`;
}
/** Excel only recognises UTF-8 with this mark in front. */
export const CSV_START = '\ufeff';
