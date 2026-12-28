import type { AuditRow, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

export interface AuditFilter { before?: number | undefined; userId?: Id<'user'> | undefined; action?: string | undefined }

/** Triggers in the database refuse to change or delete entries. */
export function auditTable(db: Database) {
  const add = db.prepare('INSERT INTO audit_log (at, user_id, action, target_id, address, details) VALUES (?, ?, ?, ?, ?, ?)');
  const read = db.prepare(`SELECT * FROM audit_log WHERE seq < ?1 AND (?2 IS NULL OR user_id = ?2 OR target_id = ?2) AND (?3 IS NULL OR action = ?3)
    ORDER BY seq DESC LIMIT ?4`);
  return {
    add(entry: Omit<AuditRow, 'seq'>): void { add.run(entry.at, entry.userId, entry.action, entry.targetId, entry.address, JSON.stringify(entry.details)); },
    /** Newest first. `userId` finds what someone did and what was done to them. */
    read: (filter: AuditFilter, limit: number): AuditRow[] => read.all(filter.before ?? Number.MAX_SAFE_INTEGER, filter.userId ?? null, filter.action ?? null, limit).map((row) => ({
      seq: Number(row['seq']), at: String(row['at']), userId: row['user_id'] as Id<'user'> | null, action: String(row['action']),
      targetId: row['target_id'] as string | null, address: row['address'] as string | null, details: JSON.parse(String(row['details'])) as Record<string, unknown>,
    })),
  };
}
