import { AppError } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

const DAY_MS = 24 * 60 * 60_000;
const AT_ONCE = 3;
interface Limits { nowMs: number; fileBytes: number; bytesPerDay: number }

/** Uploads by link that are under way, on the whole server. They count with the most they may still take, so that many at once can't get past the limit of a day. */
export class LinkUploads {
  #bytes = 0;
  readonly #open = new Map<string, number>();

  /** `work` gets the size that this file may have. */
  async run<T>(db: Database, address: string, { nowMs, fileBytes, bytesPerDay }: Limits, work: (mostBytes: number) => Promise<T>): Promise<T> {
    const open = this.#open.get(address) ?? 0;
    if (open >= AT_ONCE) throw new AppError('tooManyRequests', 'Too many uploads at the same time', { retryAfter: 5 });
    const mostBytes = Math.min(fileBytes, bytesPerDay - bytesSince(db, nowMs - DAY_MS) - this.#bytes);
    if (mostBytes <= 0) throw new AppError('tooLarge', 'No more files can be taken today');
    this.#open.set(address, open + 1);
    this.#bytes += mostBytes;
    try { return await work(mostBytes); } finally {
      this.#bytes -= mostBytes;
      const left = (this.#open.get(address) ?? 1) - 1;
      if (left > 0) this.#open.set(address, left); else this.#open.delete(address);
    }
  }
}
/** Of all links together, whether the form was sent or not. The start of the ID says that it was a link. */
const bytesSince = (db: Database, sinceMs: number): number =>
  Number(prepared(db, "SELECT coalesce(sum(size), 0) AS bytes FROM attachments WHERE uploaded_by GLOB 'fln*' AND uploaded_at > ?").get(new Date(sinceMs).toISOString())?.['bytes']);
