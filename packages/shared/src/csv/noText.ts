import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';
import { EncodingFinder } from './decode.ts';

/** How much of a file `whyNoCsv` wants to see. */
export const LOOKED_AT_BYTES = 65_536;
/** What files begin with that people mistake for a table, or that have so much text in them that they could pass as some. */
const STARTS = ['%PDF-', '\x89PNG', '\xff\xd8\xff', 'GIF8', '{\\rtf', 'SQLite format 3', '\x1f\x8b', '7z\xbc\xaf', 'Rar!']; // no text
const [ZIP, EMPTY_ZIP, OLD_OFFICE] = ['PK\x03\x04', 'PK\x05\x06', '\xd0\xcf\x11\xe0'];
/** Bytes that no text has: everything before the space but tabs, line breaks and page breaks. */
const isControl = (byte: number): boolean => byte < 9 || (byte > 13 && byte < 32);

export const ZIP_FILE: Said = phrase('This is a ZIP file. Unpack it first, and take a CSV file out of it.');
/** Why a file can't be a CSV file, with what to do instead. null: it is text. `start`: at least `LOOKED_AT_BYTES`, or all of a shorter one. */
export function whyNoCsv(start: Uint8Array, filename: string): Said | null {
  const looked = start.subarray(0, LOOKED_AT_BYTES);
  let text = '';
  for (let at = 0; at < looked.length; at += 8192) text += String.fromCharCode(...looked.subarray(at, at + 8192));
  const ending = /\.([a-z]+)$/i.exec(filename)?.[1]?.toLowerCase() ?? '';
  const [isZip, isOld] = [text.startsWith(ZIP) || text.startsWith(EMPTY_ZIP), text.startsWith(OLD_OFFICE)];
  if ((isZip && (/^xls[xmb]$/.test(ending) || text.includes('xl/workbook'))) || (isOld && (ending === 'xls' || text.includes('W\0o\0r\0k\0b\0o\0o\0k\0')))) {
    return phrase('This is an Excel file, not a CSV file. Open it in Excel, choose “Save as” and the type “CSV UTF-8”, once for each sheet, and take the new file here.');
  }
  if (isZip && (/^(ods|numbers)$/.test(ending) || text.includes('opendocument.spreadsheet'))) {
    return phrase('This is a spreadsheet, not a CSV file. Save each sheet as a CSV file in the program that it comes from, and take the new file here.');
  }
  if (isZip) return ZIP_FILE;
  if (!isOld && !STARTS.some((one) => text.startsWith(one))) {
    const finder = new EncodingFinder();
    finder.write(looked);
    if (finder.end().startsWith('utf16') || looked.reduce((sum, byte) => sum + (isControl(byte) ? 1 : 0), 0) <= looked.length / 100) return null;
  }
  return phrase('This file is no text, so it can’t be a CSV file. Save the table as a CSV file in the program that it comes from, and take the new file here.');
}
