import { describe, expect, it } from 'vitest';
import { fromTsv, toTsv } from '../../src/grid/tsv.ts';

describe('cells on the clipboard', () => {
  it.each([
    ['a\tb\nc\td', [['a', 'b'], ['c', 'd']]], ['a\tb\r\nc\td\r\n', [['a', 'b'], ['c', 'd']]], ['one', [['one']]], ['', [['']]], ['\t', [['', '']]],
    ['"two\nlines"\tb', [['two\nlines', 'b']]], ['"say ""hi"""', [['say "hi"']]], ['5" pipe\tb', [['5" pipe', 'b']]], ['"open\tb', [['"open', 'b']]], ['a\n\nb', [['a'], [''], ['b']]],
  ])('reads %j', (text, rows) => { expect(fromTsv(text)).toEqual(rows); });
  it('gets back what it wrote', () => {
    const rows = [['plain', 'with\ttab', 'with "quotes"'], ['two\r\nlines', '', '"'], ['x', 'y', '']];
    expect(fromTsv(toTsv(rows))).toEqual(rows);
  });
});
