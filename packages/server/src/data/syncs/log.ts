import { SYNC_LIMITS } from '@sharetable/shared';
import type { Id, SyncLogKind, SyncReason } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** Never a value of a cell. Records and fields of both sides, so that each side can be shown its own. */
export interface LogLine {
  kind: SyncLogKind; by?: Id<'user'> | null; reason?: SyncReason; sourceId?: Id<'record'> | null; copyId?: Id<'record'> | null; sourceFieldId?: Id<'field'>; fieldId?: Id<'field'>;
}
/** Inside the transaction that does it. */
export function writeLog(db: Database, syncId: Id<'sync'>, at: string, lines: readonly LogLine[]): void {
  if (lines.length === 0) return;
  for (const line of lines.slice(-SYNC_LIMITS.log)) {
    prepared(db, 'INSERT INTO sync_log (sync_id, at, kind, user_id, reason, source_record_id, record_id, source_field_id, field_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(syncId, at, line.kind, line.by ?? null, line.reason ?? null, line.sourceId ?? null, line.copyId ?? null, line.sourceFieldId ?? null, line.fieldId ?? null);
  }
  prepared(db, `DELETE FROM sync_log WHERE sync_id = ?1 AND seq <= (SELECT seq FROM sync_log WHERE sync_id = ?1 ORDER BY seq DESC LIMIT 1 OFFSET ${SYNC_LIMITS.log})`).run(syncId);
}
