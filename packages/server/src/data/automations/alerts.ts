import type { AutomationAlert, Id } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { toldReason } from './reasons.ts';

type Alerting = Pick<RecordStore, 'db' | 'nowMs' | 'ownersNow'>;

/**
 * Tells every Owner of the base that this run has failed, in the transaction that ends the run. One line for each automation: it counts up until
 * it is read, then begins anew. Tests don't count.
 */
export function alertOwners({ db, nowMs, ownersNow }: Alerting, runId: Id<'run'>): void {
  const run = prepared(db, `SELECT r.automation_id, a.base_id FROM runs r JOIN automations a ON a.id = r.automation_id
    JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version WHERE r.id = ? AND v.kind = 'published'`).get(runId);
  if (!run) return;
  for (const userId of ownersNow?.(run['base_id'] as Id<'base'>) ?? []) {
    prepared(db, `INSERT INTO automation_alerts (user_id, automation_id, run_id, count, at) VALUES (?, ?, ?, 1, ?) ON CONFLICT (user_id, automation_id)
      DO UPDATE SET run_id = excluded.run_id, at = excluded.at, count = CASE WHEN read_at IS NULL THEN count + 1 ELSE 1 END, read_at = NULL`).run(userId, String(run['automation_id']), runId, new Date(nowMs).toISOString());
  }
}

const ALERTS = `SELECT l.automation_id, l.run_id, l.count, l.at, l.read_at, r.error, a.name, a.base_id, b.name AS base_name FROM automation_alerts l
  JOIN runs r ON r.id = l.run_id JOIN automations a ON a.id = l.automation_id JOIN bases b ON b.id = a.base_id JOIN workspaces w ON w.id = b.workspace_id
  WHERE l.user_id = ? AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY l.read_at IS NOT NULL, l.at DESC, l.automation_id`;
/** Only of bases this person still owns. Unread ones first, the newest of each part first. While they view as somebody else there are none. */
export function alertsOf({ db, ownersNow }: Pick<Alerting, 'db' | 'ownersNow'>, { actor }: Gate, userId: Id<'user'>): AutomationAlert[] {
  if (actor.kind !== 'user' || actor.viewingAs) return [];
  const owned = new Map<Id<'base'>, boolean>();
  const owns = (id: Id<'base'>): boolean => {
    if (!owned.has(id)) owned.set(id, ownersNow?.(id).includes(userId) ?? false);
    return owned.get(id) ?? false;
  };
  return prepared(db, ALERTS).all(userId).filter((row) => owns(row['base_id'] as Id<'base'>)).map((row) => ({
    baseId: row['base_id'] as Id<'base'>, baseName: String(row['base_name']), automationId: row['automation_id'] as Id<'automation'>, name: String(row['name']),
    runId: row['run_id'] as Id<'run'>, error: toldReason(String(row['error'] ?? '')), count: Number(row['count']), at: String(row['at']), unread: row['read_at'] === null,
  }));
}
/** Inside a transaction. An alert that is about a newer run by now stays unread. */
export function readAlerts({ db, nowMs }: Pick<Alerting, 'db' | 'nowMs'>, userId: Id<'user'>, runIds: readonly Id<'run'>[]): void {
  prepared(db, 'UPDATE automation_alerts SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND run_id IN (SELECT value FROM json_each(?))').run(new Date(nowMs).toISOString(), userId, JSON.stringify(runIds));
}
/** Who has an unread alert about one of these runs, to tell their open screens. */
export const alertedBy = (db: RecordStore['db'], runIds: readonly Id<'run'>[]): Id<'user'>[] =>
  prepared(db, 'SELECT DISTINCT user_id FROM automation_alerts WHERE read_at IS NULL AND run_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(runIds)).map((row) => row['user_id'] as Id<'user'>);
