import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Id } from '@toastable/shared';
import { isUsed } from './rows.ts';

/** Part of the hourly job. Takes away the rows of pictures that no look has any more, and says which files that were. Few enough for one go. */
export function forgetUnusedPictures(db: Database, { now, neverUsed, noLongerUsed }: { now: string; /** Older than this. */ neverUsed: string; noLongerUsed: string }): string[] {
  return inTransaction(db, () => prepared(db, 'SELECT id, base_id, storage_name, unused_since, was_used FROM pictures').all().flatMap((row) => {
    const [id, since, wasUsed] = [row['id'] as Id<'picture'>, row['unused_since'] as string | null, row['was_used'] === 1];
    if (isUsed(db, row['base_id'] as Id<'base'>, id)) {
      if (since !== null || !wasUsed) prepared(db, 'UPDATE pictures SET unused_since = NULL, was_used = 1 WHERE id = ?').run(id);
      return [];
    }
    if (since === null) { prepared(db, 'UPDATE pictures SET unused_since = ? WHERE id = ?').run(now, id); return []; }
    if (since >= (wasUsed ? noLongerUsed : neverUsed)) return [];
    prepared(db, 'DELETE FROM pictures WHERE id = ?').run(id);
    return [String(row['storage_name'])];
  }));
}
