import { describe, expect, it } from 'vitest';
import { spoken } from '../../src/language/speech.ts';
import { whyNoCsv } from '../../src/csv/noText.ts';

const bytes = (text: string): Uint8Array => Uint8Array.from(text, (sign) => sign.charCodeAt(0));
const why = (content: Uint8Array, name = 'table.csv'): string | null => { const said = whyNoCsv(content, name); return said && spoken(said); };
const noise = Uint8Array.from({ length: 5000 }, (_, at) => (at * 7919) % 256);

describe('a file that is no CSV file', () => {
  it.each([
    ['an Excel file, by its name', bytes('PK\x03\x04docProps/app.xml'), 'Table.XLSX'],
    ['an Excel file with another name, by what is in it', bytes(`PK\x03\x04[Content_Types].xml${'\0'.repeat(500)}xl/workbook.xml`), 'table.csv'],
    ['an old Excel file', bytes('\xd0\xcf\x11\xe0\xa1\xb1'), 'table.xls'],
    ['an old Excel file with another name', bytes(`\xd0\xcf\x11\xe0${'\0'.repeat(500)}W\0o\0r\0k\0b\0o\0o\0k\0`), 'table.csv'],
  ])('is %s, and says how to make one', (_, content, name) => { expect(why(content, name)).toContain('This is an Excel file'); });
  it('is a spreadsheet of another program, a ZIP file, a Word file, a picture, a PDF or anything else that is no text', () => {
    expect(why(bytes('PK\x03\x04mimetypeapplication/vnd.oasis.opendocument.spreadsheet'))).toContain('This is a spreadsheet');
    expect(why(bytes('PK\x03\x04tables/a.csv'))).toContain('This is a ZIP file');
    for (const [content, name] of [[bytes('\xd0\xcf\x11\xe0\xa1\xb1'), 'letter.doc'], [bytes('\x89PNG\r\n\x1a\n'), 'a.csv'], [bytes('%PDF-1.7\n1 0 obj'), 'a.csv'], [noise, 'a.csv']] as const) expect(why(content, name)).toContain('This file is no text');
  });
  it('is none of these: text in any encoding, with a stray sign, or with nothing in it', () => {
    const wide = (text: string): Uint8Array => bytes([...text].map((sign) => `${sign}\0`).join(''));
    for (const content of ['name;city\r\nM\xfcller;K\xf6ln', 'a,b\n1,2', '', 'PK,number\n1,2', `a\0,b${'x'.repeat(500)}`, 'a\tb\n\n'].map(bytes)) expect(why(content, 'table.xlsx')).toBeNull();
    expect(why(new TextEncoder().encode('\ufeffname,city\nMüller,東京'))).toBeNull();
    expect(why(wide('name,city\r\nAnna,Bonn'))).toBeNull();
  });
});
