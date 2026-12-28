import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { dayOf } from '../../time/zones.ts';
import { prepared } from '../memory/statements.ts';
import type { Commit } from '../records/store.ts';

/**
 * Whose number of unread entries can be another one after this commit: people with news, and people with unread entries about a record that
 * changed, because it may have come into sight, gone out of it or into the trash. A record that only shows a new name of a linked one counts too,
 * because a rule can compare names. Only a guess; counting tells whether it is so. New views and options bring nothing into sight.
 * `asked`: who is there to be told. After a change of the structure only they are looked at, not everything unread in the base.
 */
export function maybeOtherNumber(db: Database, { baseId, events, changes, told, rebuilt }: Commit, asked: ReadonlySet<Id<'user'>>): Set<Id<'user'>> {
  const found = new Set(told);
  const renamed = events.filter(({ kind }) => kind === 'linkedNameChanged').map(({ recordId }) => recordId);
  const records = [...changes.map(({ id }) => id), ...renamed];
  if (rebuilt) return new Set([...found, ...withUnreadIn(db, baseId, asked)]);
  const rows = records.length === 0 ? [] : prepared(db, 'SELECT DISTINCT user_id FROM notifications WHERE read_at IS NULL AND record_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(records));
  for (const row of rows) found.add(row['user_id'] as Id<'user'>);
  return found;
}

/** Those of the people asked who have something unread in this base, whether they see it now or not. */
export const withUnreadIn = (db: Database, baseId: Id<'base'>, asked: ReadonlySet<Id<'user'>>): Set<Id<'user'>> => new Set(prepared(db, `SELECT value AS user_id FROM json_each(?) person WHERE EXISTS
  (SELECT 1 FROM notifications INDEXED BY notifications_user WHERE user_id = person.value AND base_id = ? AND read_at IS NULL)`).all(JSON.stringify([...asked]), baseId).map((row) => row['user_id'] as Id<'user'>));

/**
 * The days that "today" and the like mean now in the rules for records, as text. When it is another text, such a rule shows other records
 * although nobody changed anything. Each condition has its own time zone. A zone that nobody knows any more has no days.
 */
export function daysInRules(db: Database, nowMs: number): string {
  const zones = prepared(db, "SELECT DISTINCT part.value AS zone FROM record_rules, json_tree(record_rules.records) part WHERE part.key = 'timeZone' ORDER BY 1").all();
  return zones.map((row) => { try { return dayOf(nowMs, String(row['zone'])); } catch { return ''; } }).join();
}
