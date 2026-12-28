import type { Id, MoveKind, MoveProblem, MoveState, MoveStatus } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** How long somebody can still see what became of it. */
const KEPT_DAYS = 30;
const LISTED = 50;
export type StoredMove = Omit<MoveState, 'phase' | 'done' | 'total'>;
export interface NewMove { id: Id<'move'>; kind: MoveKind; workspaceId: Id<'workspace'>; /** null: started by itself. */ userId: Id<'user'> | null; name: string; baseId: Id<'base'> | null }
/** What came of it. */ export interface Made { baseId: Id<'base'>; snapshotId?: Id<'snapshot'>; tableId?: Id<'table'>; name: string }

const move = (row: Record<string, unknown>): StoredMove => ({
  id: row['id'] as Id<'move'>, kind: row['kind'] as MoveKind, workspaceId: row['workspace_id'] as Id<'workspace'>, name: String(row['name']), status: row['status'] as MoveStatus,
  problem: row['problem'] as MoveProblem | null, baseId: row['base_id'] as Id<'base'> | null, snapshotId: row['snapshot_id'] as Id<'snapshot'> | null, tableId: row['table_id'] as Id<'table'> | null,
  startedAt: String(row['started_at']), finishedAt: row['finished_at'] as string | null,
});

export function addMove(db: Database, { id, kind, workspaceId, userId, name, baseId }: NewMove, now: string): void {
  prepared(db, "INSERT INTO moves (id, kind, workspace_id, user_id, name, status, base_id, started_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?)").run(id, kind, workspaceId, userId, name, baseId, now);
}
export function setRunning(db: Database, id: Id<'move'>): void { prepared(db, "UPDATE moves SET status = 'running' WHERE id = ?").run(id); }
export function setMoveReady(db: Database, id: Id<'move'>, made: Made, now: string): void {
  prepared(db, "UPDATE moves SET status = 'ready', base_id = ?, snapshot_id = ?, table_id = ?, name = ?, finished_at = ? WHERE id = ?").run(made.baseId, made.snapshotId ?? null, made.tableId ?? null, made.name, now, id);
}
export function setEnded(db: Database, id: Id<'move'>, why: MoveProblem | 'stopped', now: string): void {
  prepared(db, 'UPDATE moves SET status = ?, problem = ?, finished_at = ? WHERE id = ?').run(why === 'stopped' ? 'stopped' : 'failed', why === 'stopped' ? null : why, now, id);
}
/** Only what this person started. */
export function readMove(db: Database, userId: Id<'user'>, id: Id<'move'>): StoredMove | null {
  const row = prepared(db, 'SELECT * FROM moves WHERE id = ? AND user_id = ?').get(id, userId);
  return row ? move(row) : null;
}
export const movesOf = (db: Database, userId: Id<'user'>, workspaceId: Id<'workspace'>): StoredMove[] =>
  prepared(db, 'SELECT * FROM moves WHERE user_id = ? AND workspace_id = ? ORDER BY seq DESC LIMIT ?').all(userId, workspaceId, LISTED).map(move);

/** After a crash: what was under way has ended. Returns when the earliest of them began that could have left files behind. */
export function endAllMoves(db: Database, now: string): string | null {
  const first = prepared(db, "SELECT min(started_at) AS at FROM moves WHERE status = 'running' AND kind NOT IN ('snapshot', 'export', 'table')").get()?.['at'] as string | null;
  prepared(db, "UPDATE moves SET status = 'stopped', finished_at = ? WHERE status IN ('waiting', 'running')").run(now);
  return first;
}
export function removeOldMoves(db: Database, nowMs: number): void {
  prepared(db, 'DELETE FROM moves WHERE finished_at < ?').run(new Date(nowMs - KEPT_DAYS * 86_400_000).toISOString());
}
