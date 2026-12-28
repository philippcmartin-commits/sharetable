import type { Database } from '../../db/open.ts';

interface LimitRow { count: number; since: string; blockedUntil: string | null }

export function limitsTable(db: Database) {
  const read = db.prepare('SELECT count, window_started_at, blocked_until FROM rate_limits WHERE bucket = ?');
  const write = db.prepare(`INSERT INTO rate_limits (bucket, count, window_started_at, blocked_until) VALUES (?, ?, ?, ?)
    ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, window_started_at = excluded.window_started_at, blocked_until = excluded.blocked_until`);
  const remove = db.prepare('DELETE FROM rate_limits WHERE bucket = ?');
  const removeStartingWith = db.prepare('DELETE FROM rate_limits WHERE substr(bucket, 1, length(?1)) = ?1');
  const removeOld = db.prepare('DELETE FROM rate_limits WHERE window_started_at <= ? AND (blocked_until IS NULL OR blocked_until <= ?)');
  return {
    read(bucket: string): LimitRow | null {
      const row = read.get(bucket);
      return row ? { count: Number(row['count']), since: String(row['window_started_at']), blockedUntil: row['blocked_until'] as string | null } : null;
    },
    write(bucket: string, row: LimitRow): void { write.run(bucket, row.count, row.since, row.blockedUntil); },
    remove(bucket: string): void { remove.run(bucket); },
    removeStartingWith(start: string): void { removeStartingWith.run(start); },
    removeOld(startedBefore: string, now: string): void { removeOld.run(startedBefore, now); },
  };
}
