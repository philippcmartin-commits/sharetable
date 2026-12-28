import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { FileFolder } from '../../data/files/folder.ts';
import type { ParcelTarget } from '../../data/moving/parcel/source.ts';
import type { Room } from '../files/place.ts';
import { ABOUT_PARCELS } from './about.ts';
import { ZipWriter } from './write.ts';

interface Packing { room: Room; /** For attachments. */ files: FileFolder; withFiles: boolean; nowMs: number; pack(target: ParcelTarget): Promise<unknown> }

/** Writes a parcel into a ZIP file in the room, and what it is into the same file. */
export async function zipParcel({ room, files, withFiles, nowMs, pack }: Packing): Promise<{ path: string; size: number }> {
  const path = join(room.path, 'parcel.zip');
  const writer = await ZipWriter.create(path, nowMs, (bytes) => { room.take(bytes); });
  const absent = { left: 0, gone: 0 };
  try {
    await pack({
      async records(tableId, pieces) {
        // First beside it: only then it is known whether it can be packed or gets so small that it would look like a trap.
        const beside = join(room.path, 'records.jsonl');
        let bytes = 0;
        await pipeline(Readable.from(async function* lines() { for await (const piece of pieces) { const part = Buffer.from(`${piece}\n`); room.take(part.length); bytes += part.length; yield part; } }()), createWriteStream(beside));
        await writer.addFile(`records/${tableId}.jsonl`, beside, 'pack');
        await rm(beside);
        room.give(bytes);
      },
      async file(one, storageName) {
        if (!withFiles) { absent.left += 1; return; }
        const content = await files.open(storageName);
        if (content) await writer.add(`files/${one.path}`, content, 'asItIs');
        else absent.gone += 1;
      },
      async describe(parcel) {
        const say = (count: number, why: string): void => { if (count > 0 && parcel.left.length < PARCEL_LIMITS.left) parcel.left.push({ where: parcel.base.name, what: 'file', how: 'missing', why, count }); };
        say(absent.left, phrase('It was asked for without files'));
        say(absent.gone, phrase('The file is not in the storage any more'));
        await writer.addText('parcel.json', JSON.stringify(parcel, null, 1));
        await writer.addText('README.txt', ABOUT_PARCELS);
      },
    });
    return { path, size: await writer.finish() };
  } catch (error) { await writer.discard(); throw error; }
}
