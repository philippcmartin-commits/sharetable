import type { AutomationDefinition, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** An automation that is switched on, with the version that runs. */
export interface LiveAutomation {
  id: Id<'automation'>; baseId: Id<'base'>; name: string; version: number; definition: AutomationDefinition;
  /** Events up to this one don't count for it. */ activeFromSeq: number; parallelRuns: number;
}
const LIVE = `SELECT a.id, a.base_id, a.name, a.live_version, a.active_from_seq, a.parallel_runs, v.definition FROM automations a
  JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
  JOIN bases b ON b.id = a.base_id JOIN workspaces w ON w.id = b.workspace_id
  WHERE a.state = 'on' AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND w.deleted_at IS NULL`;
/** In the order in which people see them. Without `baseId`: of all bases. */
export function liveAutomations(db: Database, baseId?: Id<'base'>): LiveAutomation[] {
  const rows = baseId === undefined ? prepared(db, `${LIVE} ORDER BY a.position, a.id`).all() : prepared(db, `${LIVE} AND a.base_id = ? ORDER BY a.position, a.id`).all(baseId);
  return rows.map((row) => ({
    id: row['id'] as Id<'automation'>, baseId: row['base_id'] as Id<'base'>, name: String(row['name']), version: Number(row['live_version']),
    definition: JSON.parse(String(row['definition'])) as AutomationDefinition, activeFromSeq: Number(row['active_from_seq']), parallelRuns: Number(row['parallel_runs']),
  }));
}
