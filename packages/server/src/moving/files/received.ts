import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { AppError, LOOKED_AT_BYTES, whyNoCsv } from '@sharetable/shared';
import type { SentFile } from '../../data/attachments/upload.ts';
import { cleanFilename } from '../../data/files/detect.ts';
import { BrokenParcel } from '../../data/moving/parcel/source.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import { MOST_BYTES } from '../zip/format.ts';
import type { Room } from './place.ts';

/** Every ZIP file begins with an entry, or it is empty. */
const isZipStart = (start: Buffer): boolean => ['PK\x03\x04', 'PK\x05\x06'].includes(start.subarray(0, 4).toString('latin1'));

/** Writes an uploaded file into the room. Only a ZIP file may be larger than other uploads, because it has all files of a base in it. */
export async function keepFile(room: Room, { filename, content }: SentFile, fileBytes: number): Promise<{ path: string; filename: string; size: number; isZip: boolean }> {
  const path = join(room.path, randomUUID());
  let [size, isZip, start] = [0, false, Buffer.alloc(0)];
  try {
    await pipeline(async function* counted() {
      for await (const part of content) {
        if (start.length < 4) { start = Buffer.concat([start, part]).subarray(0, 4); isZip = isZipStart(start); }
        if (size + part.length > (isZip ? MOST_BYTES : Math.max(4, fileBytes))) throw new AppError('tooLarge', 'This file is too large');
        room.take(part.length);
        size += part.length;
        yield part;
      }
    }, createWriteStream(path, { flags: 'wx' }));
  } catch (error) { await room.drop(path, size); throw error; }
  return { path, filename: cleanFilename(filename), size, isZip };
}

/** Refuses what is no text, with what to do instead. */
export async function needCsv(path: string, filename: string): Promise<void> {
  const file = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(LOOKED_AT_BYTES), 0, LOOKED_AT_BYTES, 0);
    const why = whyNoCsv(buffer.subarray(0, bytesRead), filename);
    if (why) throw new AppError('invalidRequest', why);
  } finally { await file.close(); }
}

/** While somebody waits for the answer, a problem with the file is told in words. */
export async function asRequest<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) {
    if (error instanceof BrokenParcel) throw new AppError('invalidRequest', error.said);
    if ((error instanceof MoveEnded && error.why === 'noSpace') || (error as { code?: string }).code === 'ENOSPC') throw new AppError('tooLarge', 'The storage for files is full');
    throw error;
  }
}
