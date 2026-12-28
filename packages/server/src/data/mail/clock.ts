import type { Database } from '../../db/open.ts';
import { nextAtHour } from '../../time/zones.ts';
import { prepared } from '../memory/statements.ts';
import { DAILY_HOUR } from '../notifications/choices.ts';

/** The longest pause between two tries, see `RETRY_MINUTES`. */
const LONGEST_PAUSE_MS = 12 * 60 * 60_000;
const DAY_MS = 86_400_000;

/**
 * A clock that ran ahead and was put right leaves times in the future behind. Without this, no mail would go out until that day comes, and
 * nothing would say so. No time here can be later than what is worked out from now. Call it inside a transaction.
 */
export function mendTimes(db: Database, nowMs: number, serverZone: string): void {
  const [now, longest, tomorrow] = [0, LONGEST_PAUSE_MS, DAY_MS].map((more) => new Date(nowMs + more).toISOString()) as [string, string, string];
  prepared(db, 'UPDATE mail_server SET since = ?1 WHERE since > ?1').run(now);
  prepared(db, 'UPDATE mail_choices SET since = ?1 WHERE since > ?1').run(now);
  prepared(db, "UPDATE mails SET next_try_at = ? WHERE state = 'waiting' AND next_try_at > ?").run(now, longest);
  for (const row of prepared(db, "SELECT user_id, time_zone FROM mail_choices WHERE choice = 'daily' AND next_daily_at > ?").all(tomorrow)) {
    const next = nextAtHour(nowMs, DAILY_HOUR, String(row['time_zone'] ?? serverZone));
    prepared(db, 'UPDATE mail_choices SET next_daily_at = ? WHERE user_id = ?').run(new Date(next).toISOString(), row['user_id'] ?? null);
  }
}
