import { setImmediate } from 'node:timers/promises';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** Runs per transaction. In between, others get their turn. */
const SLICE = 200;

/**
 * The hourly job for the setting `runHistoryDays`. Runs that wait or are running stay, however old they are. What a run did goes with it, and
 * what a test has run too: that version belongs to this one test.
 */
export async function removeOldRuns(db: Database, nowMs: number, keepDays: number): Promise<number> {
  const limit = new Date(nowMs - keepDays * 86_400_000).toISOString();
  let removed = 0;
  // They are in the order in which they came, so after a slice with only newer ones there are no old ones any more.
  for (let after = 0, isOver = false; !isOver; await setImmediate()) {
    const rows = prepared(db, `SELECT r.seq, r.id, r.automation_id, r.version, r.queued_at < ? AS old, r.status IN ('queued', 'running') AS waits, v.kind
      FROM runs r JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version WHERE r.seq > ? ORDER BY r.seq LIMIT ${SLICE}`).all(limit, after);
    const old = rows.filter((row) => row['old'] === 1 && row['waits'] === 0);
    if (old.length > 0) {
      inTransaction(db, () => {
        for (const row of old) {
          prepared(db, 'DELETE FROM runs WHERE id = ?').run(String(row['id']));
          if (row['kind'] === 'test') prepared(db, 'DELETE FROM automation_versions WHERE automation_id = ? AND version = ?').run(String(row['automation_id']), Number(row['version']));
        }
      });
    }
    removed += old.length;
    after = Number(rows.at(-1)?.['seq'] ?? 0);
    isOver = rows.length < SLICE || rows.every((row) => row['old'] === 0);
  }
  return removed;
}

/**
 * Published versions that neither the automation nor a run uses any more. The newest always stays: its number decides what the next one is called,
 * and a number must never mean two things.
 */
export function removeOldVersions(db: Database, nowMs: number, keepDays: number): number {
  const limit = new Date(nowMs - keepDays * 86_400_000).toISOString();
  return Number(prepared(db, `DELETE FROM automation_versions AS v WHERE v.kind = 'published' AND v.created_at < ?
    AND NOT EXISTS (SELECT 1 FROM automations a WHERE a.id = v.automation_id AND a.live_version = v.version)
    AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.automation_id = v.automation_id AND r.version = v.version)
    AND EXISTS (SELECT 1 FROM automation_versions newer WHERE newer.automation_id = v.automation_id AND newer.version > v.version)`).run(limit).changes);
}
