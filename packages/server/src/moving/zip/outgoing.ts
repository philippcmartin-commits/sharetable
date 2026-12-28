import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { OpenFile } from '../../data/attachments/read.ts';
import type { FileFolder } from '../../data/files/folder.ts';
import type { Moving } from '../../data/moving/moving.ts';
import type { Room, WorkPlace } from '../files/place.ts';
import { zipParcel } from './pack.ts';

interface OutgoingParts { moving: Moving; place: WorkPlace; files: FileFolder; clock(): number; hours(): number }
interface PackedBase { room: Room; path: string; size: number; baseId: Id<'base'>; filename: string; untilMs: number }

/** Whole bases as ZIP files, from the wish to the download. They wait here as long as exports do, or until the server stops. */
export class Outgoing {
  readonly #parts: OutgoingParts;
  readonly #ready = new Map<Id<'move'>, PackedBase>();
  constructor(parts: OutgoingParts) { this.#parts = parts; }

  /** `need`: sight of the whole base. Asked at once and again at the end. */
  start({ baseId, userId, withFiles, need }: { baseId: Id<'base'>; userId: Id<'user'>; withFiles: boolean; need: () => void }): Id<'move'> {
    const { moving, place, files, clock, hours } = this.#parts;
    const made: { room: Room | null } = { room: null };
    const { id } = moving.pack({
      baseId, userId, need,
      write: async (name, pack) => {
        const room = made.room = await place.room();
        const { path, size } = await zipParcel({ room, files, withFiles, nowMs: clock(), pack });
        this.#ready.set(id, { room, path, size, baseId, filename: `${name}.zip`, untilMs: clock() + hours() * 3_600_000 });
      },
      failed: async () => { this.#ready.delete(id); await made.room?.leave(); },
    });
    return id;
  }
  /** The caller has checked that the person started this one. Unknown, expired and gone with the last stop answer the same. */
  find(id: Id<'move'>): PackedBase {
    const found = this.#ready.get(id);
    if (!found || found.untilMs <= this.#parts.clock()) throw new AppError('notFound', 'This file is not there any more. Make a new one', { path: ['moveId'] });
    return found;
  }
  async removeOld(): Promise<void> {
    for (const [id, { room, untilMs }] of this.#ready) if (untilMs <= this.#parts.clock()) { this.#ready.delete(id); await room.leave(); }
  }
}

/** Open before the answer begins, so that it can still be another answer. */
export async function readZip({ path, filename, size }: PackedBase): Promise<OpenFile> {
  const stream = createReadStream(path);
  await once(stream, 'open');
  return { stream, filename, mediaType: 'application/zip', size };
}
