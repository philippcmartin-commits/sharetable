import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Statements } from './statements.ts';

/** `by` null: an account that is gone. */
interface StoredNews { id: Id<'notification'>; grantId: Id<'grant'>; by: { id: Id<'user'>; name: string } | null; at: string; unread: boolean }

/** That somebody was given a role or permission. One line for each person and grant. */
export function newsQueries(sql: Statements) {
  return {
    /** Unread ones first, each part with the newest first. */
    accessNewsOf: (userId: Id<'user'>): StoredNews[] =>
      sql.all('SELECT n.id, n.grant_id, n.by_id, n.at, n.read_at, u.name FROM access_news n LEFT JOIN users u ON u.id = n.by_id WHERE n.user_id = ? ORDER BY n.read_at IS NOT NULL, n.at DESC, n.id', userId).map((row) => ({
        id: row['id'] as Id<'notification'>, grantId: row['grant_id'] as Id<'grant'>, at: String(row['at']), unread: row['read_at'] === null,
        by: row['by_id'] === null ? null : { id: row['by_id'] as Id<'user'>, name: String(row['name']) },
      })),
    saveAccessNews: (userId: Id<'user'>, news: { id: Id<'notification'>; grantId: Id<'grant'>; by: Id<'user'>; at: string }): void => sql.run(
      `INSERT INTO access_news (user_id, grant_id, id, by_id, at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, grant_id) DO UPDATE SET id = excluded.id, by_id = excluded.by_id, at = excluded.at, read_at = NULL`,
      userId, news.grantId, news.id, news.by, news.at,
    ),
    removeAccessNews: (userId: Id<'user'>, grantId: Id<'grant'>): void => sql.run('DELETE FROM access_news WHERE user_id = ? AND grant_id = ?', userId, grantId),
  };
}

/** Inside a transaction. What came since the person looked has another ID and stays unread. */
export function readAccessNews({ db, nowMs }: { db: Database; nowMs: number }, userId: Id<'user'>, ids: readonly Id<'notification'>[]): void {
  prepared(db, 'UPDATE access_news SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))').run(new Date(nowMs).toISOString(), userId, JSON.stringify(ids));
}
