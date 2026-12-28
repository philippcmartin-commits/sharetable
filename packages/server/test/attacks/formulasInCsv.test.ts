import { describe, expect, it } from 'vitest';
import { csvLine } from '../../src/data/files/csv.ts';

/** How a spreadsheet program reads a line whose list separator is ";", as on a German Windows: a quote only counts at the start of a cell. */
function cellsWith(separator: string, line: string): string[] {
  const cells: string[] = [];
  for (let at = 0; at <= line.length;) {
    let cell = '';
    if (line[at] === '"') {
      for (at += 1; at < line.length; at += 1) { if (line[at] !== '"') cell += line[at]; else if (line[at + 1] === '"') { cell += '"'; at += 1; } else break; }
      at += 1;
    }
    while (at < line.length && line[at] !== separator) { cell += line[at]; at += 1; }
    cells.push(cell);
    at += 1;
  }
  return cells;
}
describe('marked formulas in a CSV file', () => {
  it.each([',', ';', '\t'])('stay marked where cells are parted by %j', (separator) => {
    for (const text of ['=1+1', ' =1+1', 'a;=1+1;', 'a\t=1+1\t', 'a,=1+1,']) {
      const line = csvLine(['Name', text, 'end'], true).trimEnd();
      expect([text, cellsWith(separator, line).filter((cell) => /^\s*[=+@-]/.test(cell))]).toEqual([text, []]);
    }
  });
});
