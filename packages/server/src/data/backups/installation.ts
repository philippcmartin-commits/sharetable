import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { reason } from '../automations/reasons.ts';
import { prepared } from '../memory/statements.ts';

/** Why automations of a restored copy are off. As soon as somebody switches one on or off by hand it has no reason any more, and stays as they left it. */
export const OFF_SINCE_RESTORE = reason('restored');

/** The name of the place in a backup folder. */
export const installationName = (db: Database): string => String(prepared(db, 'SELECT name FROM installation').get()?.['name']);
/** null: it was never restored, or an admin has said that it goes on. As long as it isn't null nothing starts by itself. */
export function restorePause(db: Database): { at: string; copyFrom: string } | null {
  const row = prepared(db, 'SELECT restored_at, copy_from FROM installation WHERE restored_at IS NOT NULL AND released_at IS NULL').get();
  return row ? { at: String(row['restored_at']), copyFrom: String(row['copy_from']) } : null;
}
/** Also of a base in the trash, or they would stay off when it comes back. */
export const heldAutomations = (db: Database): { id: Id<'automation'>; baseId: Id<'base'> }[] =>
  prepared(db, "SELECT id, base_id FROM automations WHERE state = 'off' AND state_reason = ? AND deleted_at IS NULL ORDER BY base_id, position, id").all(OFF_SINCE_RESTORE)
    .map((row) => ({ id: row['id'] as Id<'automation'>, baseId: row['base_id'] as Id<'base'> }));
/** Nothing from before is mailed: the original may have done that. Call it inside a transaction. */
export function endPause(db: Database, at: string): void {
  prepared(db, 'UPDATE installation SET released_at = ? WHERE restored_at IS NOT NULL').run(at);
  prepared(db, 'UPDATE mail_server SET since = ?').run(at);
}
