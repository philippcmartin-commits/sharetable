import type { QuoteTrouble } from './parse.ts';
import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

/** What a person should know about the quotation marks of a file before it is taken. Nothing if they are right. */
export function quoteNotes({ unclosed, stray }: QuoteTrouble): Said[] {
  return [
    ...(unclosed === null ? [] : [
      phrase('This file ends inside a quoted cell that begins in line {unclosed}. Probably a quotation mark is missing or too many there, and everything after it is in that one cell.', { unclosed: String(unclosed) }),
    ]),
    ...(stray ? [stray.count > 1
      ? phrase('Text stands directly after a closing quotation mark in the cell that begins in line {line}, and in {more} more. Rows can have run together there, or quotation marks of the text are gone.', {
        line: String(stray.line), more: stray.count - 1,
      })
      : phrase('Text stands directly after a closing quotation mark in the cell that begins in line {line}. Rows can have run together there, or quotation marks of the text are gone.', { line: String(stray.line) })] : []),
  ];
}
