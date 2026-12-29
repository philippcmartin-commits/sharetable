import type { Id, SnapshotReason, SnapshotSummary } from '@toastable/shared';
import { inTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';

interface StoredSnapshot {
  id: Id<'snapshot'>; baseId: Id<'base'>; name: string; reason: SnapshotReason; takenBy: Id<'user'> | null; takenAt: string; size: number; tables: number; records: number;
  /** How the base was, see `stateOf`. */ eventsSeq: number; structure: string;
}

/** Inside the transaction that ends the move. */
export function addSnapshot(db: Database, one: StoredSnapshot, files: Iterable<string>): void {
  prepared(db, 'INSERT INTO snapshots (id, base_id, name, reason, taken_by, taken_at, size, table_count, record_count, events_seq, structure) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(one.id, one.baseId, one.name, one.reason, one.takenBy, one.takenAt, one.size, one.tables, one.records, one.eventsSeq, one.structure);
  prepared(db, `INSERT INTO snapshot_files (snapshot_id, storage_name, size) SELECT ?, value,
    coalesce((SELECT size FROM attachments WHERE storage_name = value), (SELECT size FROM pictures WHERE storage_name = value), 0) FROM json_each(?)`).run(one.id, JSON.stringify([...files]));
}
export const snapshotsOf = (db: Database, baseId: Id<'base'>): SnapshotSummary[] =>
  prepared(db, `SELECT s.*, u.name AS person, (SELECT count(*) FROM snapshot_files f WHERE f.snapshot_id = s.id) AS files
    FROM snapshots s LEFT JOIN users u ON u.id = s.taken_by AND u.status <> 'removed' WHERE s.base_id = ? ORDER BY s.taken_at DESC, s.rowid DESC`).all(baseId).map((row) => ({
    id: row['id'] as Id<'snapshot'>, name: String(row['name']), reason: row['reason'] as SnapshotReason, takenBy: row['person'] === null ? null : { id: row['taken_by'] as Id<'user'>, name: String(row['person']) },
    takenAt: String(row['taken_at']), size: Number(row['size']), tables: Number(row['table_count']), records: Number(row['record_count']), files: Number(row['files']),
  }));
/** The newest ones of each base that isn't in the trash. The base with the newest of all comes first. */
export function newestSnapshots(db: Database, perBase: number, mostBases: number): { id: Id<'base'>; name: string; snapshots: { at: string; isByHand: boolean }[] }[] {
  const rows = prepared(db, `SELECT * FROM (
    SELECT b.id, b.name, s.taken_at, s.reason, row_number() OVER (PARTITION BY b.id ORDER BY s.taken_at DESC, s.rowid DESC) AS place, max(s.taken_at) OVER (PARTITION BY b.id) AS newest
    FROM snapshots s JOIN bases b ON b.id = s.base_id AND b.deleted_at IS NULL JOIN workspaces w ON w.id = b.workspace_id AND w.deleted_at IS NULL
  ) WHERE place <= ? ORDER BY newest DESC, id, place`).all(perBase);
  const bases = new Map<string, ReturnType<typeof newestSnapshots>[number]>();
  for (const row of rows) {
    const base = bases.get(String(row['id'])) ?? { id: row['id'] as Id<'base'>, name: String(row['name']), snapshots: [] };
    base.snapshots.push({ at: String(row['taken_at']), isByHand: row['reason'] === 'person' });
    bases.set(base.id, base);
  }
  return [...bases.values()].slice(0, mostBases);
}
export function snapshotIn(db: Database, baseId: Id<'base'>, id: Id<'snapshot'>): { id: Id<'snapshot'>; name: string; takenAt: string } | null {
  const row = prepared(db, 'SELECT name, taken_at FROM snapshots WHERE id = ? AND base_id = ?').get(id, baseId);
  return row ? { id, name: String(row['name']), takenAt: String(row['taken_at']) } : null;
}
export const isSnapshot = (db: Database, id: string): boolean => prepared(db, 'SELECT 1 FROM snapshots WHERE id = ?').get(id) !== undefined;
export function removeRow(db: Database, id: Id<'snapshot'>): void { inTransaction(db, () => { prepared(db, 'DELETE FROM snapshots WHERE id = ?').run(id); }); }

/** Of bases that were deleted for good. */
export const withoutBase = (db: Database): Id<'snapshot'>[] => prepared(db, 'SELECT id FROM snapshots WHERE base_id NOT IN (SELECT id FROM bases)').all().map((row) => row['id'] as Id<'snapshot'>);
/** Taken by themselves, beyond the newest ones of each base. */
export const beyond = (db: Database, kept: number): Id<'snapshot'>[] => prepared(db, `SELECT id FROM (
    SELECT id, row_number() OVER (PARTITION BY base_id ORDER BY taken_at DESC, rowid DESC) AS place FROM snapshots WHERE reason <> 'person') WHERE place > ?`).all(kept).map((row) => row['id'] as Id<'snapshot'>);
export function lastAutomatic(db: Database, baseId: Id<'base'>): string | null {
  return prepared(db, "SELECT max(taken_at) AS at FROM snapshots WHERE base_id = ? AND reason <> 'person'").get(baseId)?.['at'] as string | null;
}
export function lastState(db: Database, baseId: Id<'base'>): { eventsSeq: number; structure: string } | null {
  const row = prepared(db, 'SELECT events_seq, structure FROM snapshots WHERE base_id = ? ORDER BY taken_at DESC, rowid DESC LIMIT 1').get(baseId);
  return row ? { eventsSeq: Number(row['events_seq']), structure: String(row['structure']) } : null;
}
