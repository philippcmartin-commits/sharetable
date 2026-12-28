import { AppError } from '@sharetable/shared';
import type { AutomationDefinition, AutomationDraft, AutomationState, Id, NamedUser } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { keepUses } from './secretUses.ts';

/** The whole row, with the version that runs. */
export interface StoredAutomation {
  id: Id<'automation'>; baseId: Id<'base'>; name: string; description: string; section: string; draft: AutomationDraft; revision: number; changedBy: Id<'user'> | null; parallelRuns: number;
  state: AutomationState; stateReason: string; /** null: never published. */ live: { version: number; definition: AutomationDefinition } | null;
}
const SELECT = `SELECT a.id, a.base_id, a.name, a.description, a.section, a.draft, a.revision, a.changed_by, a.parallel_runs, a.state, a.state_reason, a.live_version, v.definition
  FROM automations a LEFT JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version`;
const from = (row: Row): StoredAutomation => ({
  id: row['id'] as Id<'automation'>, baseId: row['base_id'] as Id<'base'>, name: String(row['name']), description: String(row['description']), section: String(row['section']),
  draft: JSON.parse(String(row['draft'])) as AutomationDraft, revision: Number(row['revision']), changedBy: row['changed_by'] as Id<'user'> | null, parallelRuns: Number(row['parallel_runs']),
  state: row['state'] as AutomationState, stateReason: String(row['state_reason']),
  live: row['live_version'] === null ? null : { version: Number(row['live_version']), definition: JSON.parse(String(row['definition'])) as AutomationDefinition },
});

/** In the order in which people see them. */
export const storedAutomations = (db: Database, baseId: Id<'base'>): StoredAutomation[] =>
  prepared(db, `${SELECT} WHERE a.base_id = ? AND a.deleted_at IS NULL ORDER BY a.position, a.id`).all(baseId).map(from);

const unknown = (): AppError => new AppError('notFound', 'This automation does not exist');
/** One of another base is as unknown as one in the trash. */
export function storedAutomation(db: Database, baseId: Id<'base'>, id: Id<'automation'>): StoredAutomation {
  const row = prepared(db, `${SELECT} WHERE a.id = ? AND a.base_id = ? AND a.deleted_at IS NULL`).get(id, baseId);
  if (!row) throw unknown();
  return from(row);
}
export function trashedAutomation(db: Database, baseId: Id<'base'>, id: Id<'automation'>): StoredAutomation {
  const row = prepared(db, `${SELECT} WHERE a.id = ? AND a.base_id = ? AND a.deleted_at IS NOT NULL`).get(id, baseId);
  if (!row) throw unknown();
  return from(row);
}

/** Tests save what they run as a version too, and all versions are counted together. It gets the secrets that the draft was allowed. Inside a transaction. */
export function saveVersion(db: Database, { id, definition, kind, by, nowMs }: { id: Id<'automation'>; definition: AutomationDraft; kind: 'published' | 'test'; by: Id<'user'> | null; nowMs: number }): number {
  const version = Number(prepared(db, 'SELECT coalesce(max(version), 0) + 1 AS next FROM automation_versions WHERE automation_id = ?').get(id)?.['next']);
  prepared(db, 'INSERT INTO automation_versions (automation_id, version, definition, kind, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, version, JSON.stringify(definition), kind, by, new Date(nowMs).toISOString());
  keepUses(db, id, version);
  return version;
}

/** null: nobody, or an account that is gone. */
export function personOf(db: Database, id: Id<'user'> | null): NamedUser | null {
  const row = id === null ? undefined : prepared(db, 'SELECT name FROM users WHERE id = ?').get(id);
  return row && id !== null ? { id, name: String(row['name']) } : null;
}
