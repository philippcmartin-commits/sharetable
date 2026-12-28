import { describe, expect, it } from 'vitest';
import { CsvParser, parseCsv } from '../../src/csv/parse.ts';

describe('CSV parsing', () => {
  it.each([
    ['one row', 'a,b,c', ',', [['a', 'b', 'c']]],
    ['trailing LF', 'a,b,c\n', ',', [['a', 'b', 'c']]],
    ['two rows', 'a,b\n1,2\n', ',', [['a', 'b'], ['1', '2']]],
    ['CRLF', 'a,b\r\n1,2\r\n', ',', [['a', 'b'], ['1', '2']]],
    ['CR', 'a,b\r1,2\r', ',', [['a', 'b'], ['1', '2']]],
    ['mixed line ends', 'a,b\r\n1,2\n3,4\r5,6', ',', [['a', 'b'], ['1', '2'], ['3', '4'], ['5', '6']]],
    ['last line without end', 'a,b\n1,2', ',', [['a', 'b'], ['1', '2']]],
    ['blank lines skipped', 'a,b\n\n\n1,2\n', ',', [['a', 'b'], ['1', '2']]],
    ['blank CRLF and CR skipped', 'a\r\n\r\n\r\nb\r\r', ',', [['a'], ['b']]],
    ['quoted separator', '"a,b",c', ',', [['a,b', 'c']]],
    ['quoted line break', '"a\nb",c', ',', [['a\nb', 'c']]],
    ['quoted CRLF kept', '"a\r\nb",c', ',', [['a\r\nb', 'c']]],
    ['quoted CR kept', '"a\rb",c', ',', [['a\rb', 'c']]],
    ['doubled quotes', '"a""b",c', ',', [['a"b', 'c']]],
    ['quote inside plain text', '5",c', ',', [['5"', 'c']]],
    ['space before quote stays', ' "a",b', ',', [[' "a"', 'b']]],
    ['spaces kept', ' a , b ', ',', [[' a ', ' b ']]],
    ['leading zeros kept', '007,0010,0', ',', [['007', '0010', '0']]],
    ['semicolon', 'a;b;c;d', ';', [['a', 'b', 'c', 'd']]],
    ['tab', 'a\tb\n1\t2', '\t', [['a', 'b'], ['1', '2']]],
    ['pipe', 'a|b|c', '|', [['a', 'b', 'c']]],
    ['separator at end', 'a,b,', ',', [['a', 'b', '']]],
    ['only separators', ',,', ',', [['', '', '']]],
    ['text after closing quote', '"a"b,c', ',', [['ab', 'c']]],
    ['empty quoted field', '""', ',', [['']]],
    ['spaces only line kept', '   \n', ',', [['   ']]],
    ['unicode kept', 'héllo,😀', ',', [['héllo', '😀']]],
    ['unterminated quote', '"a,b\nc', ',', [['a,b\nc']]],
    ['ragged rows kept', 'a,b\n1\n1,2,3', ',', [['a', 'b'], ['1'], ['1', '2', '3']]],
    ['empty text', '', ',', []],
    ['only line breaks', '\n\r\n\r', ',', []],
    ['quoted fields in a row', '"a","b","c"', ',', [['a', 'b', 'c']]],
    ['quoted empty apart from blank line', '\n""\n\n', ',', [['']]],
    ['quoted separator then quoted quote', '"a,b","c""d"', ',', [['a,b', 'c"d']]],
    ['newline after CRLF quoted field', '"a\r\n",b\r\nc,d', ',', [['a\r\n', 'b'], ['c', 'd']]],
  ] as const)('%s', (_name, text, separator, expected) => {
    expect(parseCsv(text, separator)).toEqual(expected);
  });

  it('reads pieces split anywhere', () => {
    const parser = new CsvParser(',');
    const rows: string[][] = [];
    for (const piece of ['a,"b', '\r\nc",d\r', '\n1,2']) rows.push(...parser.write(piece));
    rows.push(...parser.end());
    expect(rows).toEqual([['a', 'b\r\nc', 'd'], ['1', '2']]);
  });

  it('keeps a closing quote at a piece boundary', () => {
    const parser = new CsvParser(',');
    const rows: string[][] = [];
    for (const piece of ['"a"', ',b']) rows.push(...parser.write(piece));
    rows.push(...parser.end());
    expect(rows).toEqual([['a', 'b']]);
  });

  it('keeps a doubled quote at a piece boundary', () => {
    const parser = new CsvParser(',');
    const rows: string[][] = [];
    for (const piece of ['"a"', '"', 'b"']) rows.push(...parser.write(piece));
    rows.push(...parser.end());
    expect(rows).toEqual([['a"b']]);
  });

  it('handles CRLF split between pieces without an empty row', () => {
    const parser = new CsvParser(',');
    const rows: string[][] = [];
    for (const piece of ['a,b\r', '\n1,2\n']) rows.push(...parser.write(piece));
    rows.push(...parser.end());
    expect(rows).toEqual([['a', 'b'], ['1', '2']]);
  });

  const troubleOf = (text: string, size = text.length || 1): CsvParser['trouble'] => {
    const parser = new CsvParser(',');
    for (let at = 0; at < text.length; at += size) parser.write(text.slice(at, at + size));
    parser.end();
    return parser.trouble;
  };
  it.each([
    ['a,b\nc,"5 inch\nb,x\nd,y\n', { unclosed: 2, stray: null }],
    ['a,b\r\n\r\n"x\r\ny",1\r\nc,"5 inch\r\nb,x', { unclosed: 5, stray: null }],
    ['a,b\r"x\ry",1\rc,"5', { unclosed: 4, stray: null }],
    ['a,b\n1,"5 inch\n2,"6 inch\n3,z\n', { unclosed: null, stray: { line: 2, count: 1 } }],
    ['a\nx,"55" LCD"\ny,"2" wide\n', { unclosed: null, stray: { line: 2, count: 2 } }],
    ['a,"b" ,"c""d","e\nf"\n"",""\n', { unclosed: null, stray: null }],
    ['a,5" x\n', { unclosed: null, stray: null }],
    ['a,"b"', { unclosed: null, stray: null }],
  ])('says where the quotation marks of %j are wrong', (text, trouble) => {
    for (const size of [undefined, 1, 2, 3]) expect(troubleOf(text, size), String(size)).toEqual(trouble);
  });

  it.each(['sep=;\r\na;b\n1;2', '"sep=;"\na;b\n1;2', '\nSEP=;\na;b\n1;2'])('takes the first line of %j for what it is', (text) => {
    expect(parseCsv(text, ';')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('leaves such a line elsewhere, and one that says more', () => {
    expect(parseCsv('a\nsep=;', ';')).toEqual([['a'], ['sep=', '']]);
    expect(parseCsv('sep=ab\n1', ',')).toEqual([['sep=ab'], ['1']]);
    expect(parseCsv('sep=,', ',')).toEqual([]);
  });

  it('emits a quoted field that begins at a piece boundary', () => {
    const parser = new CsvParser(',');
    const rows: string[][] = [];
    for (const piece of ['a,', '"', 'b"']) rows.push(...parser.write(piece));
    rows.push(...parser.end());
    expect(rows).toEqual([['a', 'b']]);
  });
});
