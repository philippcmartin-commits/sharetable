import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { PARCEL_LIMITS } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { linesOf } from './lines.ts';
import { BrokenParcel } from './source.ts';
import type { ParcelSource } from './source.ts';

/** Size of a plain file. null for everything else: nothing there, a folder, or a link that could lead anywhere. */
async function sizeOf(path: string): Promise<number | null> {
  try { const found = await lstat(path); return found.isFile() ? found.size : null; } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '')) return null;
    throw error;
  }
}

/** A parcel in a folder, as readers of other programs write it. IDs and names of files were checked against their form before they become a path here. */
export function folderSource(folder: string): ParcelSource {
  return {
    async describe() {
      const path = join(folder, 'parcel.json');
      const size = await sizeOf(path);
      if (size === null) throw new BrokenParcel('There is no parcel.json');
      if (size > PARCEL_LIMITS.describeBytes) throw new BrokenParcel('parcel.json is too long');
      let text = '';
      for await (const part of createReadStream(path, 'utf8')) text += String(part);
      return text;
    },
    async *lines(tableId: Id<'table'>) {
      const path = join(folder, 'records', `${tableId}.jsonl`);
      if (await sizeOf(path) !== null) yield* linesOf(createReadStream(path), PARCEL_LIMITS.lineBytes);
    },
    async file({ path }) {
      const whole = join(folder, 'files', path);
      return await sizeOf(whole) === null ? null : createReadStream(whole);
    },
  };
}
