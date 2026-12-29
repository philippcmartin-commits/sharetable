import { AppError, LOOK_PICTURE_LIMITS, phrase } from '@toastable/shared';
import type { Id, Parcel, Said } from '@toastable/shared';
import { inTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import type { FileFolder } from '../../files/folder.ts';
import { addPicture } from '../../looks/rows.ts';
import { needPicture, wholeOf } from '../../looks/upload.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { Progress } from '../progress.ts';
import type { ArrivingFiles, CopiedFile } from './files.ts';

interface Around { db: Database; baseId: Id<'base'>; files: FileFolder; arriving: ArrivingFiles; renewal: Renewal; left: Leftovers; progress: Progress; userId: Id<'user'>; now: string }

/**
 * The pictures of all looks, checked like an upload. Returns the parcel without the names of those that didn't come along: a look with a picture
 * that is not there would be refused, and the form or the page with it.
 */
export async function arrivePictures(around: Around, parcel: Parcel): Promise<Parcel> {
  const { db, baseId, arriving, renewal, left, progress, userId, now } = around;
  const arrived = new Set<string>();
  for (const { id, file } of parcel.pictures ?? []) {
    progress.check();
    if (arrived.has(id)) continue;
    const copied = file.size > LOOK_PICTURE_LIMITS.bytes ? phrase('It is too large') : await arriving.copy(file);
    const mediaType = isCopied(copied) ? await checked(around, copied) : null;
    if (!isCopied(copied) || mediaType === null) {
      left.add({ where: phrase('Pictures of looks', {}), what: 'file', how: 'missing', why: isCopied(copied) ? phrase('It is no picture that can be shown here') : copied, original: file.filename });
      continue;
    }
    inTransaction(db, () => { addPicture(db, { ...copied, mediaType, id: renewal.know('picture', id) }, { baseId, by: userId, at: now }); });
    arriving.kept([copied]);
    arrived.add(id);
  }
  return withPictures(parcel, arrived);
}
const isCopied = (one: CopiedFile | Said): one is CopiedFile => typeof one === 'object' && 'storageName' in one;

/** null: it isn't one, and its file is gone again. */
async function checked({ files, arriving }: Around, copied: CopiedFile): Promise<string | null> {
  try { return needPicture(await wholeOf(files.read(copied.storageName), LOOK_PICTURE_LIMITS.bytes)); } catch (error) {
    await arriving.remove([copied]);
    if (error instanceof AppError) return null;
    throw error;
  }
}

/** Settings are only read later, so a look is whatever stands under that name in a form. */
function withPictures(parcel: Parcel, arrived: ReadonlySet<string>): Parcel {
  const keep = <T>(look: T): T => {
    if (typeof look !== 'object' || look === null) return look;
    return Object.fromEntries(Object.entries(look).filter(([key, value]) => !(key === 'logo' || key === 'banner') || (typeof value === 'string' && arrived.has(value)))) as T;
  };
  const inForm = (config: unknown): unknown => (typeof config === 'object' && config !== null && 'look' in config ? { ...config, look: keep(config.look) } : config);
  return {
    ...parcel, base: { ...parcel.base, look: keep(parcel.base.look) },
    tables: parcel.tables.map((table) => ({ ...table, views: table.views.map((view) => ({ ...view, config: inForm(view.config) })) })),
    interfaces: parcel.interfaces.map((one) => ({ ...one, look: keep(one.look), pages: one.pages.map((page) => ({ ...page, draft: inForm(page.draft), published: inForm(page.published) })) })),
  };
}
