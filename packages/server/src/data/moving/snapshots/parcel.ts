import { PARCEL_LIMITS } from '@sharetable/shared';
import type { FileFolder } from '../../files/folder.ts';
import { linesOf } from '../parcel/lines.ts';
import { readJson } from '../parcel/json.ts';
import { BrokenParcel } from '../parcel/source.ts';
import type { ParcelSource, ParcelTarget } from '../parcel/source.ts';
import type { SealedReader, SealedWriter } from './sealed.ts';
import type { SealedRights } from './sealedRights.ts';

const [DESCRIPTION, RIGHTS] = ['parcel', 'rights'];
/** Rules are a small part of a base. */
const MOST_RIGHTS = 100_000_000;

async function* once(text: string): AsyncGenerator<string> { yield await Promise.resolve(text); }
async function* asLines(pieces: AsyncIterable<string>): AsyncGenerator<string> { for await (const piece of pieces) yield `${piece}\n`; }

/** A parcel in one sealed file. Files of cells aren't copied: they stay in the storage as long as a snapshot names them. */
export const sealedTarget = (writer: SealedWriter): ParcelTarget => ({
  records: (tableId, pieces) => writer.part(`records/${tableId}`, asLines(pieces)),
  file: () => Promise.resolve(),
  describe: (parcel) => writer.part(DESCRIPTION, once(JSON.stringify(parcel))),
});
export const sealRights = (writer: SealedWriter, rights: SealedRights): Promise<void> => writer.part(RIGHTS, once(JSON.stringify(rights)));

export function sealedSource(reader: SealedReader, files: FileFolder): ParcelSource {
  return {
    isSnapshot: true,
    describe: () => reader.text(DESCRIPTION, PARCEL_LIMITS.describeBytes),
    async *lines(tableId) {
      const content = reader.part(`records/${tableId}`);
      if (content) yield* linesOf(content, PARCEL_LIMITS.lineBytes);
    },
    // The name in the storage is its name in the parcel.
    file: ({ path }) => files.open(path),
  };
}
export async function sealedRightsIn(reader: SealedReader): Promise<SealedRights> {
  const json = readJson(await reader.text(RIGHTS, MOST_RIGHTS));
  if (!json) throw new BrokenParcel('The rules in this snapshot cannot be read');
  return json.value as SealedRights;
}
