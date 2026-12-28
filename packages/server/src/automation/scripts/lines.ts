import type { Readable } from 'node:stream';

/** The other side has begun a line that is longer than allowed. */
export class LineTooLong extends Error {}
const NEWLINE = 10;

/** The lines of a stream, read no faster than they are taken. Never holds more than one line of `most` bytes, however it arrives. */
export async function* linesOf(stream: Readable, most: number): AsyncGenerator<string, void> {
  let held = Buffer.allocUnsafe(0);
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    for (let from = 0; from < chunk.length;) {
      const end = chunk.indexOf(NEWLINE, from);
      const piece = chunk.subarray(from, end < 0 ? chunk.length : end);
      if (size + piece.length > most) throw new LineTooLong();
      if (end >= 0 && size === 0) yield piece.toString('utf8');
      else {
        // Twice as large each time, so a line that comes byte by byte isn't copied again for each of them.
        if (size + piece.length > held.length) { const larger = Buffer.allocUnsafe(Math.max(65_536, 2 * (size + piece.length))); held.copy(larger, 0, 0, size); held = larger; }
        piece.copy(held, size);
        size += piece.length;
        if (end >= 0) { const line = held.toString('utf8', 0, size); held = Buffer.allocUnsafe(0); size = 0; yield line; }
      }
      from = end < 0 ? chunk.length : end + 1;
    }
  }
}
