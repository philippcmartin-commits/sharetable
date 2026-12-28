import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { KEPT_PER_PERSON } from './notices.ts';

const DAYS = 180;

/** The hourly job: what is older than half a year, that of access which was taken away again, what is beyond the newest `KEPT_PER_PERSON` of a person, and everything of people who were removed. */
export function removeOldNotifications(db: Database, nowMs: number): void {
  const before = new Date(nowMs - DAYS * 86_400_000).toISOString();
  inTransaction(db, () => {
    prepared(db, 'DELETE FROM notifications WHERE at < ?').run(before);
    prepared(db, 'DELETE FROM access_news WHERE at < ? OR grant_id NOT IN (SELECT id FROM role_grants UNION ALL SELECT id FROM separate_grants)').run(before);
    prepared(db, 'DELETE FROM notifications WHERE seq IN (SELECT seq FROM (SELECT seq, row_number() OVER (PARTITION BY user_id ORDER BY seq DESC) AS place FROM notifications) WHERE place > ?)').run(KEPT_PER_PERSON);
    prepared(db, `DELETE FROM automation_message_readers WHERE at < ?1 OR user_id IN (SELECT id FROM users WHERE status = 'removed')
      OR seq IN (SELECT seq FROM (SELECT seq, row_number() OVER (PARTITION BY user_id ORDER BY seq DESC) AS place FROM automation_message_readers) WHERE place > ?2)`).run(before, KEPT_PER_PERSON);
    prepared(db, 'DELETE FROM automation_messages WHERE NOT EXISTS (SELECT 1 FROM automation_message_readers WHERE message_id = automation_messages.id)').run();
    for (const sql of ['DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE status = \'removed\')', 'DELETE FROM follows WHERE user_id IN (SELECT id FROM users WHERE status = \'removed\')',
      'DELETE FROM notification_levels WHERE user_id IN (SELECT id FROM users WHERE status = \'removed\')', 'DELETE FROM mail_choices WHERE user_id IN (SELECT id FROM users WHERE status = \'removed\')']) prepared(db, sql).run();
  });
}
