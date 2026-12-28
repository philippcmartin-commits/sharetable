import type { AutomationDefinition, Id, Trigger } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { savedAlone } from '../../db/together.ts';
import { prepared } from '../memory/statements.ts';

/** An automation and its next planned time. */
export interface Due {
  automationId: Id<'automation'>; plannedMs: number; version: number; trigger: Trigger;
  /** Switched on and not in the trash. */ isOn: boolean; /** Its base, or the workspace of it. */ isBaseInTrash: boolean;
}

/** null: it has no more times. */
export function setNext(db: Database, automationId: Id<'automation'>, nextMs: number | null): void {
  prepared(db, 'INSERT INTO schedules (automation_id, next_at) VALUES (?, ?) ON CONFLICT (automation_id) DO UPDATE SET next_at = excluded.next_at')
    .run(automationId, nextMs === null ? null : new Date(nextMs).toISOString());
}
/** For an automation that is switched off, or has another trigger now. */
export function forget(db: Database, automationId: Id<'automation'>): void {
  prepared(db, 'DELETE FROM schedules WHERE automation_id = ?').run(automationId);
}

const PLANNED = `SELECT s.automation_id, s.next_at, a.live_version, v.definition, a.state = 'on' AND a.deleted_at IS NULL AS is_on,
      b.deleted_at IS NOT NULL OR w.deleted_at IS NOT NULL AS is_base_in_trash
    FROM schedules s JOIN automations a ON a.id = s.automation_id JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
      JOIN bases b ON b.id = a.base_id JOIN workspaces w ON w.id = b.workspace_id`;
/** Whose time has come, the oldest first. */
export const due = (db: Database, nowMs: number): Due[] => read(db, `${PLANNED} WHERE s.next_at <= ? ORDER BY s.next_at, a.position, a.id`, nowMs);
/** Whose time is still to come. */
export const later = (db: Database, nowMs: number): Due[] => read(db, `${PLANNED} WHERE s.next_at > ?`, nowMs);
function read(db: Database, sql: string, nowMs: number): Due[] {
  return prepared(db, sql).all(new Date(nowMs).toISOString()).map((row) => ({
    automationId: row['automation_id'] as Id<'automation'>, plannedMs: Date.parse(String(row['next_at'])), version: Number(row['live_version']),
    trigger: (JSON.parse(String(row['definition'])) as AutomationDefinition).trigger, isOn: row['is_on'] === 1, isBaseInTrash: row['is_base_in_trash'] === 1,
  }));
}
/** The next planned time of all. */
export function earliest(db: Database): number | null {
  const at = prepared(db, 'SELECT min(next_at) AS at FROM schedules').get()?.['at'];
  return typeof at === 'string' ? Date.parse(at) : null;
}

/** For the rounds of the timer: a run and the next time are saved together or not at all, and never with the request that set the timer. */
export const saveStart = (db: Database, work: () => void): void => { savedAlone(() => { inTransaction(db, work); }); };
