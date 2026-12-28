import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/**
 * The record matches from now on. false: it did before, so nothing starts. A record that was removed for good in the meantime can't be
 * a member any more.
 */
export const joins = (db: Database, automationId: Id<'automation'>, recordId: Id<'record'>, seq: number): boolean =>
  Number(prepared(db, 'INSERT INTO automation_members (automation_id, record_id, since_seq) SELECT ?, id, ? FROM records WHERE id = ? ON CONFLICT DO NOTHING').run(automationId, seq, recordId).changes) === 1;

export function leaves(db: Database, automationId: Id<'automation'>, recordId: Id<'record'>): void {
  prepared(db, 'DELETE FROM automation_members WHERE automation_id = ? AND record_id = ?').run(automationId, recordId);
}

/** The number of the newest event. */
export const newestSeq = (db: Database): number => Number(prepared(db, 'SELECT max(seq) AS seq FROM events').get()?.['seq'] ?? 0);

/** Exactly these records match, and nothing starts because of it. Events up to now don't count for the automation any more. */
export function fillMembers(db: Database, automationId: Id<'automation'>, recordIds: readonly Id<'record'>[]): void {
  const seq = newestSeq(db);
  const ids = JSON.stringify(recordIds);
  // Most stay when only the steps are new. Sorted, because then the rows go into the table one after the other.
  prepared(db, 'DELETE FROM automation_members WHERE automation_id = ? AND record_id NOT IN (SELECT value FROM json_each(?))').run(automationId, ids);
  prepared(db, 'INSERT INTO automation_members (automation_id, record_id, since_seq) SELECT ?, value, ? FROM json_each(?) WHERE true ORDER BY value ON CONFLICT DO NOTHING').run(automationId, seq, ids);
  prepared(db, 'UPDATE automations SET active_from_seq = ? WHERE id = ?').run(seq, automationId);
}

/** Belongs into the transaction that changes tables or fields. Other records may match afterwards. */
export function oweRefill(db: Database, baseId: Id<'base'>): void {
  prepared(db, "INSERT INTO automation_refills (base_id) SELECT ?1 WHERE EXISTS (SELECT 1 FROM automations WHERE base_id = ?1 AND state = 'on' AND deleted_at IS NULL) ON CONFLICT DO NOTHING").run(baseId);
}
export const isRefillOwed = (db: Database, baseId: Id<'base'>): boolean => prepared(db, 'SELECT 1 FROM automation_refills WHERE base_id = ?').get(baseId) !== undefined;
export function refillDone(db: Database, baseId: Id<'base'>): void { prepared(db, 'DELETE FROM automation_refills WHERE base_id = ?').run(baseId); }
