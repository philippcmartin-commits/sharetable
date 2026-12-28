import { createReadStream } from 'node:fs';
import { AppError, CsvParser, DECODERS, EncodingFinder, findSeparator, IMPORT_LIMITS, phrase } from '@sharetable/shared';
import type { Encoding, ImportFileChange, QuoteTrouble, Separator } from '@sharetable/shared';
import { Breaks } from '../../data/moving/pace.ts';

/** Characters of one value, far more than a cell takes, and values of one row. */
const [LONGEST_VALUE, WIDEST_ROW] = [2_000_000, 100_000];
const SAMPLE_BYTES = 200_000;
interface Written { encoding: Encoding; separator: Separator }
/** `unreadable`: characters that aren't in this encoding. */
interface Found extends Written { unreadable: number }

/** The encoding needs the whole file, because the one sign that isn't UTF-8 can be the last one. The separator only needs its beginning. */
export async function howWritten(path: string, chosen: ImportFileChange): Promise<Found> {
  const finder = new EncodingFinder();
  const [breaks, start] = [new Breaks(), [] as Buffer[]];
  let length = 0;
  for await (const part of createReadStream(path) as AsyncIterable<Buffer>) {
    if (length < SAMPLE_BYTES) start.push(part);
    length += part.length;
    finder.write(part);
    await breaks.maybe();
  }
  const found = finder.end();
  const encoding = chosen.encoding ?? found;
  return { encoding, unreadable: encoding === 'utf8' ? finder.unreadable : 0, separator: chosen.separator ?? findSeparator(new TextDecoder(DECODERS[encoding]).decode(Buffer.concat(start))) };
}

/** The rows of a file, as many at a time as one piece of it holds. The same each time. `onEnd`: which quotation marks were wrong. */
export async function* rowsOf(path: string, { encoding, separator }: Written, onEnd?: (trouble: QuoteTrouble) => void): AsyncGenerator<string[][]> {
  const [decoder, parser, breaks] = [new TextDecoder(DECODERS[encoding]), new CsvParser(separator), new Breaks()];
  for await (const part of createReadStream(path) as AsyncIterable<Buffer>) {
    const rows = parser.write(decoder.decode(part, { stream: true }));
    if (parser.open.characters > LONGEST_VALUE || parser.open.values > WIDEST_ROW) {
      throw new AppError('invalidRequest', phrase('One value of this file never ends. It begins in line {line}. Probably a quotation mark is missing there, or this is not a CSV file', { line: String(parser.open.line) }));
    }
    if (rows.length > 0) yield rows;
    await breaks.maybe();
  }
  const rest = [...parser.write(decoder.decode()), ...parser.end()];
  onEnd?.(parser.trouble);
  if (rest.length > 0) yield rest;
}

interface Row { /** Of the file, counted from 1 with the header. Empty lines don't count. */ line: number; values: string[] }
/** Without the header, and without rows that have nothing but separators. */
export async function* recordsOf(path: string, written: Written, hasHeader: boolean): AsyncGenerator<Row[]> {
  let line = 0;
  for await (const rows of rowsOf(path, written)) {
    const found: Row[] = [];
    for (const values of rows) {
      line += 1;
      if ((line === 1 && hasHeader) || values.every((value) => value.trim() === '')) continue;
      found.push({ line, values: values.length > IMPORT_LIMITS.columns ? values.slice(0, IMPORT_LIMITS.columns) : values });
    }
    yield found;
  }
}
