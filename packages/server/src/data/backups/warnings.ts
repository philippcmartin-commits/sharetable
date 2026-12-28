import type { Id, InboxWarning, ServerWarning } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';

type Store = Pick<RecordStore, 'db' | 'nowMs'>;
type UserId = Id<'user'>;
/** `id` says the reason and the folder, so the same one is recognised at the next look. */
export interface Warning extends ServerWarning { id: string }
const shown = (row: Record<string, unknown>): Warning => ({ id: String(row['id']), kind: row['kind'] as Warning['kind'], path: row['path'] as string | null, since: String(row['since']) });

/**
 * Makes the lines of everyone in `people` say what is wrong now. Who has a warning already doesn't get it again, also if they have read it. A reason that is gone
 * takes its line along. Answers for whom something changed. Call it inside a transaction.
 */
export function setWarnings({ db }: Store, people: readonly UserId[], warnings: readonly Warning[]): UserId[] {
  const changed = new Set<UserId>();
  for (const row of prepared(db, 'DELETE FROM server_warnings WHERE user_id NOT IN (SELECT value FROM json_each(?1)) OR id NOT IN (SELECT value FROM json_each(?2)) RETURNING user_id')
    .all(JSON.stringify(people), JSON.stringify(warnings.map(({ id }) => id)))) changed.add(row['user_id'] as UserId);
  for (const userId of people) {
    for (const { id, kind, path, since } of warnings) {
      if (prepared(db, 'INSERT INTO server_warnings (user_id, id, kind, path, since) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').run(userId, id, kind, path, since).changes > 0) changed.add(userId);
    }
  }
  return [...changed];
}
export const warnedPeople = (db: RecordStore['db']): UserId[] => prepared(db, 'SELECT DISTINCT user_id FROM server_warnings').all().map((row) => row['user_id'] as UserId);
/** Inside a transaction. */
export function dropWarnings(db: RecordStore['db'], people: readonly UserId[]): void { prepared(db, 'DELETE FROM server_warnings WHERE user_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(people)); }
/** What anybody was warned of the last time. */
export const warnedOf = (db: RecordStore['db']): Set<string> => new Set(prepared(db, 'SELECT DISTINCT id FROM server_warnings').all().map((row) => String(row['id'])));

/** Lines are only there for people with `settings.manage`, see `setWarnings`. While somebody views as another person there are none. */
export function warningsOf({ db }: Pick<Store, 'db'>, { actor }: Gate, userId: UserId): InboxWarning[] {
  if (actor.kind !== 'user' || actor.viewingAs) return [];
  return prepared(db, 'SELECT * FROM server_warnings WHERE user_id = ? ORDER BY read_at IS NOT NULL, since DESC, id').all(userId).map((row) => ({ ...shown(row), unread: row['read_at'] === null }));
}
export const warningsFor = (db: RecordStore['db'], userId: UserId | null): ServerWarning[] =>
  prepared(db, 'SELECT * FROM server_warnings WHERE user_id = ? ORDER BY since DESC, id').all(userId).map((row) => { const { kind, path, since } = shown(row); return { kind, path, since }; });
/** Inside a transaction. */
export function readWarnings({ db, nowMs }: Store, userId: UserId, ids: readonly string[]): void {
  prepared(db, 'UPDATE server_warnings SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (SELECT value FROM json_each(?))').run(new Date(nowMs).toISOString(), userId, JSON.stringify(ids));
}
/** What a mail is about, if it is still so and still unread. */
export const warningsInMail = (db: RecordStore['db'], mailId: Id<'mail'>): Warning[] => prepared(db, 'SELECT * FROM server_warnings WHERE mail_id = ? AND read_at IS NULL ORDER BY since, id').all(mailId).map(shown);
