import { createReadStream } from 'node:fs';
import { crc32, createInflateRaw } from 'node:zlib';
import { pipeline } from 'node:stream';
import { phrase } from '@sharetable/shared';
import { BrokenZip, DEFLATED } from './format.ts';
import type { ZipEntry } from './directory.ts';

const damaged = (): BrokenZip => new BrokenZip(phrase('Something in the ZIP file is damaged: it does not fit its size or its checksum'));

/** What an entry holds, piece by piece. It ends with an error as soon as there is more than its directory says, and at the end if there is less or something else. */
export async function* contentOf(zip: string, { method, packed, size, crc, start }: ZipEntry): AsyncGenerator<Buffer> {
  const raw = packed === 0 ? null : createReadStream(zip, { start, end: start + packed - 1 });
  let [length, sum] = [0, 0];
  const inflate = method === DEFLATED ? createInflateRaw() : null;
  // An entry without anything that says it is packed: nothing would come out of it.
  if (inflate && !raw) throw damaged();
  if (inflate && raw) pipeline(raw, inflate, () => undefined);
  try {
    for await (const part of (inflate ?? raw ?? []) as AsyncIterable<Buffer>) {
      length += part.length;
      if (length > size) throw damaged();
      sum = crc32(part, sum);
      yield part;
    }
    if (length !== size || sum !== crc || (inflate && inflate.bytesWritten !== packed)) throw damaged();
  } catch (error) {
    throw /^Z_/.test(String((error as { code?: unknown }).code)) ? damaged() : error;
  } finally { raw?.destroy(); inflate?.destroy(); }
}
