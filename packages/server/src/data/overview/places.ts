import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export interface LivePlace { id: Id<'base'>; name: string; timeZone: string; workspace: { id: Id<'workspace'>; name: string } }
/** All bases that are not in the trash, in the order of the start page. Whoever shows them has to look who may know of them. */
export const livePlaces = (db: Database): LivePlace[] => prepared(db, `SELECT b.id, b.name, b.time_zone, b.workspace_id, w.name AS workspace_name FROM workspaces w JOIN bases b ON b.workspace_id = w.id
  WHERE w.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY w.position, w.id, b.position, b.id`).all().map((row) => ({
  id: row['id'] as Id<'base'>, name: String(row['name']), timeZone: String(row['time_zone']), workspace: { id: row['workspace_id'] as Id<'workspace'>, name: String(row['workspace_name']) },
}));
