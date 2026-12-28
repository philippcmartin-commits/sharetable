import { describe, expect, it } from 'vitest';
import { csvLine } from '../../src/data/files/csv.ts';

/** How a spreadsheet program reads a line if its own list separator is another one than that of the file: a quote only counts at the start of a cell. */
function cellsWith(separator: string, line: string): string[] {
  const cells: string[] = [];
  for (let at = 0; at <= line.length; at += 1) {
    let cell = '';
    if (line[at] === '"') {
      for (at += 1; at < line.length; at += 1) { if (line[at] !== '"') cell += line[at]; else if (line[at + 1] === '"') { cell += '"'; at += 1; } else break; }
      at += 1;
    }
    for (; at < line.length && line[at] !== separator; at += 1) cell += line[at];
    cells.push(cell);
  }
  return cells;
}
const TEXTS = ['=1+1', 'a;=1+1;', 'a\t=1+1\t', 'a,=1+1,', "a,=cmd|'/c calc'!A0,", 'a, @SUM(1),', 'a,"=1+1,', 'a;"=1+1;', 'a\t""=1+1\t', 'a, " "@SUM(1),'];

describe.each([',', ';'] as const)('a file with %j between the cells', (written) => {
  it.each([',', ';', '\t'])('has no formula for a program that parts cells by %j', (read) => {
    const formulas = TEXTS.map((text) => [text, cellsWith(read, csvLine(['Name', text, 'end'], true, written).trimEnd()).filter((cell) => /^\s*[=+@-]/.test(cell))]);
    expect(formulas).toEqual(TEXTS.map((text) => [text, []]));
  });
});
