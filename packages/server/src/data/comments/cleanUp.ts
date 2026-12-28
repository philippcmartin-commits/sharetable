import type { Database } from '../../db/open.ts';
import { inTransaction } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

const DAY = 86_400_000;

/**
 * Forgets removed comments after a day. Until then the row keeps its text, because an automation that starts on the comment
 * may not have read it yet; nobody else gets to see it. With replies, or when somebody else removed it, the row stays without text. The earlier
 * texts go in both cases. Call it about once an hour.
 */
export function forgetRemovedComments(db: Database, nowMs: number): void {
  const before = new Date(nowMs - DAY).toISOString();
  inTransaction(db, () => {
    prepared(db, 'DELETE FROM comments WHERE deleted_at < ? AND removed_by IS NULL AND NOT EXISTS (SELECT 1 FROM comments reply WHERE reply.reply_to = comments.id)').run(before);
    prepared(db, 'DELETE FROM comment_versions WHERE comment_id IN (SELECT id FROM comments WHERE deleted_at < ?)').run(before);
    prepared(db, "UPDATE comments SET text = '' WHERE deleted_at < ? AND text <> ''").run(before);
  });
}
