import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** How many comments and replies there are to read, for those records that have any. Only for records that the person sees, at a place with comments. */
export function commentCounts(db: Database, ids: readonly Id<'record'>[]): Map<Id<'record'>, number> {
  const rows = prepared(db, 'SELECT record_id, count(*) AS n FROM comments WHERE record_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL GROUP BY record_id').all(JSON.stringify(ids));
  return new Map(rows.map((row) => [row['record_id'] as Id<'record'>, Number(row['n'])]));
}
