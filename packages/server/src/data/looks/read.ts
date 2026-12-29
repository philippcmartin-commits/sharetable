import { once } from 'node:events';
import { AppError } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import type { OpenFile } from '../attachments/read.ts';
import type { FileFolder } from '../files/folder.ts';
import type { Database } from '../../db/open.ts';
import { storedInterfaces, storedPages } from '../pages/stored.ts';
import { opensBase } from '../structure/describe.ts';
import type { Builder } from '../structure/request.ts';
import { pictureIn } from './rows.ts';
import type { StoredPicture } from './rows.ts';

const unknown = (): AppError => new AppError('notFound', 'This picture does not exist, or you have no access to it');
interface Shelf { db: Database; files: FileFolder }

/** For people who are signed in. With interfaces only, they get what those interfaces show, and nothing says that there is more. */
export async function readPicture(shelf: Shelf, builder: Builder, baseId: Id<'base'>, id: Id<'picture'>): Promise<OpenFile> {
  const { db } = shelf;
  if (!opensBase({ db }, builder, baseId) && !isInOpenInterface(db, builder, baseId, id)) throw unknown();
  return openPicture(shelf, pictureIn(db, baseId, id));
}
function isInOpenInterface(db: Database, { may }: Builder, baseId: Id<'base'>, id: Id<'picture'>): boolean {
  return storedInterfaces(db, baseId).some(({ id: interfaceId, look }) => {
    const scope = { level: 'interface', id: interfaceId } as const;
    if (!may('record.read', scope)) return false;
    if (look?.logo === id || look?.banner === id) return true;
    const builds = may('interface.edit', scope);
    return storedPages(db, interfaceId).some(({ draft, published }) => published?.includes(id) === true || (builds && draft.includes(id)));
  });
}
/** Whoever asks has shown that they may have it. */
export async function openPicture({ files }: Pick<Shelf, 'files'>, picture: StoredPicture | null): Promise<OpenFile> {
  if (!picture) throw unknown();
  const stream = files.read(picture.storageName);
  // Until it is open, the answer can still become an error.
  await once(stream, 'open');
  return { stream, filename: `picture.${picture.mediaType.slice('image/'.length)}`, mediaType: picture.mediaType, size: picture.size };
}
