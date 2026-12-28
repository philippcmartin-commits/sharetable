import { setImmediate } from 'node:timers/promises';
import type { Id } from '@sharetable/shared';
import { inTransaction, inTransactionWithoutTraces } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** Records per transaction. In between, others get their turn. */
const SLICE = 500;
/** Things that are older than ?1 in the trash, or inside of something that is. ?2: tables that stay for now, as a list. */
// no text
const OLD = `old_workspaces AS (SELECT id FROM workspaces WHERE deleted_at < ?1),
  old_bases AS (SELECT id FROM bases WHERE (deleted_at < ?1 AND arriving = 0) OR workspace_id IN old_workspaces),
  old_tables AS (SELECT id FROM tables WHERE (deleted_at < ?1 AND id NOT IN (SELECT value FROM json_each(?2))) OR base_id IN old_bases),
  old_interfaces AS (SELECT id FROM interfaces WHERE deleted_at < ?1 OR base_id IN old_bases),
  old_automations AS (SELECT id FROM automations WHERE deleted_at < ?1 OR base_id IN old_bases),
  old_extensions AS (SELECT id FROM extensions WHERE deleted_at < ?1 OR workspace_id IN old_workspaces)`;

/** From the inside out. What hangs on a row by a foreign key with CASCADE goes with it. */
const CONTAINERS = [
  // Published forms are kept by the ID of their view or page.
  // no text
  `form_links WHERE form_id IN (SELECT id FROM views WHERE deleted_at < ?1 OR table_id IN old_tables) OR form_id IN (SELECT id FROM pages WHERE deleted_at < ?1 OR interface_id IN old_interfaces)`,
  'view_link_pages WHERE page_id IN (SELECT id FROM pages WHERE deleted_at < ?1 OR interface_id IN old_interfaces)', 'view_links WHERE interface_id IN old_interfaces',
  'views WHERE deleted_at < ?1 OR table_id IN old_tables',
  'pages WHERE deleted_at < ?1 OR interface_id IN old_interfaces',
  'runs WHERE automation_id IN old_automations', 'automation_versions WHERE automation_id IN old_automations', 'automations WHERE id IN old_automations',
  'extension_places WHERE deleted_at < ?1 OR base_id IN old_bases', 'extension_versions WHERE extension_id IN old_extensions', 'extensions WHERE id IN old_extensions',
  'exports WHERE table_id IN old_tables', 'secrets WHERE base_id IN old_bases', 'events WHERE table_id IN old_tables',
  ...['role_grants', 'separate_grants'].map((table) => `${table} WHERE scope_id IN old_workspaces OR scope_id IN old_bases OR scope_id IN old_tables OR scope_id IN old_interfaces`),
  'fields WHERE deleted_at < ?1 OR table_id IN old_tables',
  'interfaces WHERE id IN old_interfaces', 'tables WHERE id IN old_tables', 'bases WHERE id IN old_bases', 'workspaces WHERE id IN old_workspaces',
];

/** The hourly job: what has been in the trash for longer than the setting `trashDays` is deleted for good. `waiting`: tables that stay for now. Nothing here is loaded in memory. */
export async function purgeTrash(db: Database, nowMs: number, keepDays: number, waiting: readonly Id<'table'>[] = []): Promise<{ records: number }> {
  const limit = new Date(nowMs - keepDays * 86_400_000).toISOString();
  const stay = JSON.stringify(waiting);
  let records = 0;
  for (let removed = SLICE; removed === SLICE; await setImmediate()) records += removed = purgeRecords(db, limit, stay);
  const hasSecrets = prepared(db, `WITH ${OLD} SELECT 1 FROM secrets WHERE base_id IN old_bases LIMIT 1`).get(limit, stay) !== undefined;
  (hasSecrets ? inTransactionWithoutTraces : inTransaction)(db, () => {
    for (const field of prepared(db, `SELECT f.id, f.table_id FROM fields f JOIN tables t ON t.id = f.table_id WHERE f.deleted_at < ?1 AND (t.deleted_at IS NULL OR t.deleted_at >= ?1)`).all(limit)) {
      prepared(db, `UPDATE records SET cells = json_remove(cells, '$.' || ?1), computed = json_remove(computed, '$.' || ?1)
        WHERE table_id = ?2 AND (json_type(cells, '$.' || ?1) IS NOT NULL OR json_type(computed, '$.' || ?1) IS NOT NULL)`).run(String(field['id']), String(field['table_id']));
    }
    for (const rows of CONTAINERS) prepared(db, `WITH ${OLD} DELETE FROM ${rows}`).run(limit, stay);
  });
  return { records };
}

function purgeRecords(db: Database, limit: string, stay: string): number {
  return inTransaction(db, () => {
    const ids = JSON.stringify(prepared(db, `WITH ${OLD} SELECT id FROM records WHERE (deleted_at IS NOT NULL AND deleted_at < ?1) OR table_id IN old_tables LIMIT ${SLICE}`).all(limit, stay).map((row) => row['id']));
    prepared(db, 'DELETE FROM events WHERE record_id IN (SELECT value FROM json_each(?))').run(ids);
    return Number(prepared(db, 'DELETE FROM records WHERE id IN (SELECT value FROM json_each(?))').run(ids).changes);
  });
}
