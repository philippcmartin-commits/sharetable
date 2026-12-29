import { createHash } from 'node:crypto';
import type { Id } from '@toastable/shared';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';

/** Everything of a base that has no events: how it is built. */
const PARTS = [
  'SELECT name, time_zone, look FROM bases WHERE id = ?', 'SELECT id, name, description, primary_field_id, position FROM tables WHERE base_id = ? AND deleted_at IS NULL ORDER BY id',
  'SELECT f.id, f.name, f.description, f.type, f.options, f.default_value, f.position FROM fields f JOIN tables t ON t.id = f.table_id WHERE t.base_id = ? AND f.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY f.id',
  'SELECT v.id, v.name, v.config, v.locked, v.position FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? AND v.deleted_at IS NULL AND v.owner_id IS NULL ORDER BY v.id',
  'SELECT id, name, description, section, draft, live_version, parallel_runs, position FROM automations WHERE base_id = ? AND deleted_at IS NULL ORDER BY id',
  'SELECT id, name, description, position, icon, color, look, navigation FROM interfaces WHERE base_id = ? AND deleted_at IS NULL ORDER BY id',
  'SELECT p.id, p.name, p.draft, p.published, p.position FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ? AND p.deleted_at IS NULL ORDER BY p.id',
  'SELECT id, name, config, position FROM extension_places WHERE base_id = ? AND deleted_at IS NULL ORDER BY id',
] as const;

export function structureOf(db: Database, baseId: Id<'base'>): string {
  const hash = createHash('sha256');
  for (const sql of PARTS) for (const row of prepared(db, sql).iterate(baseId)) hash.update(JSON.stringify(row));
  return hash.digest('hex');
}
/** The last event of the whole installation. */
export const lastEvent = (db: Database): number => Number(prepared(db, 'SELECT max(seq) AS seq FROM events').get()?.['seq'] ?? 0);

/** Whether somebody changed a record of this base after one event and up to another. Events have no order by base, so all of them are looked through, a few at a time. */
export async function hasEvents(db: Database, baseId: Id<'base'>, after: number, last: number): Promise<boolean> {
  const pace = new Pace(1000, 50_000);
  for (let at = after; at < last;) {
    const found = await pace.piece((size) => {
      const from = at;
      at += size;
      return prepared(db, 'SELECT 1 FROM events WHERE seq > ? AND seq <= ? AND base_id = ? LIMIT 1').get(from, Math.min(at, last), baseId) !== undefined;
    });
    if (found) return true;
  }
  return false;
}
