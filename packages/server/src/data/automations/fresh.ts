import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** A run somebody has not been told of. */
export interface FreshRun { seq: number; id: Id<'run'>; automationId: Id<'automation'>; baseId: Id<'base'>; hasFailed: boolean }
export const newestRun = (db: Database): number => Number(prepared(db, 'SELECT max(seq) AS seq FROM runs').get()?.['seq'] ?? 0);
/** The next ones after this number, in the order in which they came. */
export const runsAfter = (db: Database, seq: number, limit: number): FreshRun[] =>
  prepared(db, `SELECT r.seq, r.id, r.automation_id, a.base_id, r.status IN ('failed', 'stoppedLoop') AS failed FROM runs r JOIN automations a ON a.id = r.automation_id WHERE r.seq > ? ORDER BY r.seq LIMIT ?`).all(seq, limit)
    .map((row) => ({ seq: Number(row['seq']), id: row['id'] as Id<'run'>, automationId: row['automation_id'] as Id<'automation'>, baseId: row['base_id'] as Id<'base'>, hasFailed: row['failed'] === 1 }));

export const pausedAutomations = (db: Database): { id: Id<'automation'>; baseId: Id<'base'> }[] =>
  prepared(db, "SELECT id, base_id FROM automations WHERE state = 'pausedLoop' AND deleted_at IS NULL").all().map((row) => ({ id: row['id'] as Id<'automation'>, baseId: row['base_id'] as Id<'base'> }));
/** Whether anything in this base can start by itself. */
export const hasLive = (db: Database, baseId: Id<'base'>): boolean => prepared(db, "SELECT 1 FROM automations WHERE base_id = ? AND state = 'on' AND deleted_at IS NULL LIMIT 1").get(baseId) !== undefined;
