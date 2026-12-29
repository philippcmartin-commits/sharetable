import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/**
 * How full the storage is: finished attachments, pictures, exports and snapshots together with everything on its way. Uploads count with the most they may
 * still take, exports and snapshots with what they have written. One for the whole server, or two could each take the last free place.
 */
export class StorageUse {
  #underway = 0;
  #finished = 0;

  /** What is left of `limit`, now and whenever it is asked again. The database is only read once; files removed since then do not count, which errs on the safe side. */
  free(db: Database, limit: number): () => number {
    const before = storedBytes(db) - this.#finished;
    return () => limit - before - this.#finished - this.#underway;
  }
  begin(bytes: number): void { this.#underway += bytes; }
  /** `stored`: size of the file if there is one now, 0 if it failed. */ end(bytes: number, stored: number): void { this.#underway -= bytes; this.#finished += stored; }
}

/** Files that are finished: attachments, pictures of looks, exports and snapshots, and once each those that are only there for snapshots any more. */
export const storedBytes = (db: Database): number =>
  Number(prepared(db, `SELECT (SELECT coalesce(sum(size), 0) FROM attachments) + (SELECT coalesce(sum(size), 0) FROM pictures) + (SELECT coalesce(sum(size), 0) FROM exports) + (SELECT coalesce(sum(size), 0) FROM snapshots)
    + (SELECT coalesce(sum(size), 0) FROM (SELECT storage_name, max(size) AS size FROM snapshot_files GROUP BY storage_name) f
      WHERE NOT EXISTS (SELECT 1 FROM attachments a WHERE a.storage_name = f.storage_name) AND NOT EXISTS (SELECT 1 FROM pictures p WHERE p.storage_name = f.storage_name)) AS bytes`).get()?.['bytes']);
export const databaseBytes = (db: Database): number => Number(prepared(db, 'SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()').get()?.['bytes']);
