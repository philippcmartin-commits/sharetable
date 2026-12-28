import { AppError } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { StorageUse } from '../files/storage.ts';

export const UPLOADS_AT_ONCE = 10;
interface Slot { maxBytes: number; /** Gives the place back. `stored`: size of the file if it was saved. */ done(stored: number): void }

/** Uploads under way. Each counts with the most it may still take, so that many at once can't fill the disk. One for the whole server. */
export class UploadSlots {
  readonly #open = new Map<string, number>();
  readonly #use: StorageUse;
  constructor(use: StorageUse) { this.#use = use; }

  take(db: Database, uploader: string, wanted: number, storageBytes: number): Slot {
    const open = this.#open.get(uploader) ?? 0;
    if (open >= UPLOADS_AT_ONCE) throw new AppError('tooManyRequests', 'Too many uploads at the same time', { retryAfter: 5 });
    const maxBytes = Math.min(wanted, this.#use.free(db, storageBytes)());
    if (maxBytes <= 0) throw new AppError('tooLarge', 'The storage for files is full');
    this.#open.set(uploader, open + 1);
    this.#use.begin(maxBytes);
    return {
      maxBytes,
      done: (stored) => {
        this.#use.end(maxBytes, stored);
        const left = (this.#open.get(uploader) ?? 1) - 1;
        if (left > 0) this.#open.set(uploader, left);
        else this.#open.delete(uploader);
      },
    };
  }
}
