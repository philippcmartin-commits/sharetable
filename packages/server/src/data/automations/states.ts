import type { AutomationState, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/* Each of these belongs into the transaction of `Matcher.switching`, which knows what counts until now. */

export function setLive(db: Database, id: Id<'automation'>, version: number): void { prepared(db, 'UPDATE automations SET live_version = ? WHERE id = ?').run(version, id); }
export function setState(db: Database, id: Id<'automation'>, state: Exclude<AutomationState, 'pausedLoop'>): void {
  prepared(db, "UPDATE automations SET state = ?, state_reason = '' WHERE id = ?").run(state, id);
}
/** Into the trash. */
export function removeRow(db: Database, id: Id<'automation'>, nowMs: number): void {
  prepared(db, 'UPDATE automations SET deleted_at = ? WHERE id = ?').run(new Date(nowMs).toISOString(), id);
}
