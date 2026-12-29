import { Readable } from 'node:stream';
import { AppError, newId, phrase, LOOK_PICTURE_LIMITS, LOOK_PICTURE_TYPES } from '@toastable/shared';
import type { Id, SavedPicture } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import type { FileContext, SentFile } from '../attachments/upload.ts';
import { detectType } from '../files/detect.ts';
import { prepared } from '../memory/statements.ts';
import { storedInterface } from '../pages/stored.ts';
import { needPlace, openTable } from '../structure/request.ts';
import type { Builder, StructureContext } from '../structure/request.ts';
import { pixelsOf } from './pixels.ts';
import { addPicture } from './rows.ts';

/** Of one person in a day, used or not: whoever may make a form for themselves could fill the disk with them. */
const MOST_IN_A_DAY = 100;
const DAY_MS = 86_400_000;
type PicturePlace = Id<'base'> | Id<'interface'> | Id<'table'>;

const refuse = (message: ReturnType<typeof phrase>): never => { throw new AppError('invalidValue', message); };
/** What makes a file a picture that every browser shows and that can do nothing else. Also for those out of a parcel. */
export function needPicture(content: Buffer): string {
  const mediaType = detectType(content, '');
  if (!(LOOK_PICTURE_TYPES as readonly string[]).includes(mediaType)) refuse(phrase('A picture has to be a PNG, JPEG, WebP or GIF file'));
  const pixels = pixelsOf(content, mediaType);
  if (!pixels) refuse(phrase('This picture is damaged'));
  else if (Math.max(pixels.width, pixels.height) > LOOK_PICTURE_LIMITS.pixels) refuse(phrase('A picture can be at most {most} pixels wide and high', { most: String(LOOK_PICTURE_LIMITS.pixels) }));
  return mediaType;
}

/** Whoever may change the look there may bring a picture for it. */
function needRight(context: StructureContext, builder: Builder, baseId: Id<'base'>, place: PicturePlace): void {
  if (place.startsWith('app')) {
    if (place !== baseId) throw new AppError('notFound', 'This does not exist, or you have no access to it');
    needPlace(builder, 'base.manage', { level: 'base', id: baseId });
  } else if (place.startsWith('itf')) {
    const id = place as Id<'interface'>;
    storedInterface(context.db, baseId, id);
    needPlace(builder, 'interface.edit', { level: 'interface', id });
  } else openTable(context, builder, baseId, place as Id<'table'>, 'view.personal');
}

/**
 * Takes in one picture. It waits for a look that names it, for a day. The rights are checked before the first byte and again when the file is
 * here, because an upload takes time: that is why this takes a way to make a builder.
 */
export async function uploadPicture(
  { files, slots, limits, ...context }: StructureContext & Omit<FileContext, 'store'>, builderNow: () => Builder, { baseId, place }: { baseId: Id<'base'>; place: PicturePlace }, file: () => Promise<SentFile>,
): Promise<SavedPicture> {
  const { db } = context;
  const check = (): Id<'user'> => {
    const builder = builderNow();
    needRight(context, builder, baseId, place);
    const { userId } = builder.gate;
    if (!userId || builder.gate.readOnly) throw new AppError('notAllowed', 'Only people can upload a picture');
    if (Number(prepared(db, 'SELECT count(*) AS n FROM pictures WHERE uploaded_by = ? AND uploaded_at > ?').get(userId, new Date(context.clock() - DAY_MS).toISOString())?.['n']) >= MOST_IN_A_DAY) {
      throw new AppError('tooLarge', 'You have uploaded many pictures today. Try again tomorrow');
    }
    return userId;
  };
  const slot = slots.take(db, check(), LOOK_PICTURE_LIMITS.bytes, limits().storageBytes);
  let stored = 0;
  try {
    const content = await wholeOf((await file()).content, slot.maxBytes);
    const mediaType = needPicture(content);
    const saved = await files.save(Readable.from([content]), '', LOOK_PICTURE_LIMITS.bytes);
    try {
      const id = newId('picture');
      inTransaction(db, () => { addPicture(db, { ...saved, mediaType, id }, { baseId, by: check(), at: new Date(context.clock()).toISOString() }); });
      stored = saved.size;
      return { id };
    } catch (error) {
      // If Windows holds the file right now, the hourly job removes it.
      await files.remove(saved.storageName).catch(() => undefined);
      throw error;
    }
  } finally { slot.done(stored); }
}
/** Small enough for the memory, and nothing is written before it is known to be a picture. */
export async function wholeOf(content: AsyncIterable<Uint8Array>, mostBytes: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of content) {
    size += part.length;
    if (size > mostBytes) throw new AppError('tooLarge', phrase('A picture can have at most {most} MB', { most: String(LOOK_PICTURE_LIMITS.bytes / 1024 / 1024) }));
    parts.push(part);
  }
  return Buffer.concat(parts);
}
