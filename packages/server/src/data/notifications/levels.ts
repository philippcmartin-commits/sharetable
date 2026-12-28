import { DEFAULT_LEVEL } from '@sharetable/shared';
import type { Id, NotificationLevel, NotificationReason } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

type UserId = Id<'user'>;
type RecordId = Id<'record'>;
/** What one person has chosen in the three places. null: nothing there. */
interface Chosen { general: NotificationLevel | null; base: NotificationLevel | null; record: NotificationLevel | null }

/** A record beats its base, a base beats the general level. */
export const effective = ({ general, base, record }: Chosen): NotificationLevel => record ?? base ?? general ?? DEFAULT_LEVEL;

/** Whether somebody with this level hears of it. `follows`: they follow the record. */
export function hears(level: NotificationLevel, reason: NotificationReason, follows: boolean): boolean {
  if (level === 'off') return false;
  return reason !== 'comment' || level === 'all' || (level === 'following' && follows);
}

/** The choices of these people for these records of one base, read at once: a change can be about many records and people. */
export function chosenBy(db: Database, baseId: Id<'base'>, users: Iterable<UserId>, records: Iterable<RecordId>): (userId: UserId, recordId: RecordId) => Chosen {
  const found = new Map<string, NotificationLevel>();
  const rows = prepared(db, `SELECT user_id, base_id, record_id, level FROM notification_levels WHERE user_id IN (SELECT value FROM json_each(?1))
    AND (base_id IS NULL OR base_id = ?2) AND (record_id IS NULL OR record_id IN (SELECT value FROM json_each(?3)))`).all(JSON.stringify([...users]), baseId, JSON.stringify([...records]));
  const key = (userId: unknown, place: unknown): string => `${String(userId)} ${String(place ?? '')}`;
  for (const row of rows) found.set(key(row['user_id'], row['record_id'] ?? row['base_id']), row['level'] as NotificationLevel);
  const at = (userId: UserId, place: string | null): NotificationLevel | null => found.get(key(userId, place)) ?? null;
  return (userId, recordId) => ({ general: at(userId, null), base: at(userId, baseId), record: at(userId, recordId) });
}

/** null takes the own level of this place away. Must run inside a transaction. */
export function chooseLevel(db: Database, userId: UserId, place: { baseId: Id<'base'> | null; recordId: RecordId | null }, level: NotificationLevel | null): void {
  prepared(db, 'DELETE FROM notification_levels WHERE user_id = ? AND base_id IS ? AND record_id IS ?').run(userId, place.baseId, place.recordId);
  if (level !== null) prepared(db, 'INSERT INTO notification_levels (user_id, base_id, record_id, level) VALUES (?, ?, ?, ?)').run(userId, place.baseId, place.recordId, level);
}
