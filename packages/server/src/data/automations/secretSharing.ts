import type { Id, PeopleAnswer, SecretSharing } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export type SecretId = Id<'secret'>;
type BaseId = Id<'base'>;

const byName = (rows: readonly Record<string, unknown>[]): Map<string, SecretId> => new Map(rows.map((row) => [String(row['name']), row['id'] as SecretId]));
/** All of the base. A script has to name a secret exactly as it is written. */
export const secretIds = (db: Database, baseId: BaseId): Map<string, SecretId> => byName(prepared(db, 'SELECT id, name FROM secrets WHERE base_id = ?').all(baseId));
/** Those that are shared with this person or made by them. It says nothing about their right to write scripts, without which it is worth nothing. */
export const sharedSecrets = (db: Database, baseId: BaseId, userId: Id<'user'>): Map<string, SecretId> => byName(prepared(db, `SELECT s.id, s.name FROM secrets s
  WHERE s.base_id = ?1 AND (s.created_by = ?2 OR s.shared = 'everybody' OR (s.shared = 'chosen' AND EXISTS (SELECT 1 FROM secret_shares c WHERE c.secret_id = s.id
    AND (c.user_id = ?2 OR c.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?2)))))`).all(baseId, userId));

/** People whose account is gone are left out. */
export function chosenFor(db: Database, id: SecretId): PeopleAnswer {
  const rows = prepared(db, `SELECT u.id AS user_id, g.id AS group_id, coalesce(u.name, g.name) AS name FROM secret_shares c LEFT JOIN users u ON u.id = c.user_id LEFT JOIN groups g ON g.id = c.group_id
    WHERE c.secret_id = ? AND (u.id IS NULL OR u.status <> 'removed') ORDER BY name COLLATE NOCASE`).all(id);
  return {
    users: rows.filter((row) => row['user_id'] !== null).map((row) => ({ id: row['user_id'] as Id<'user'>, name: String(row['name']) })),
    groups: rows.filter((row) => row['group_id'] !== null).map((row) => ({ id: row['group_id'] as Id<'group'>, name: String(row['name']) })),
  };
}
/** Inside the transaction that makes or changes the secret. */
export function writeShares(db: Database, id: SecretId, sharing: SecretSharing): void {
  prepared(db, 'UPDATE secrets SET shared = ? WHERE id = ?').run(sharing.with, id);
  prepared(db, 'DELETE FROM secret_shares WHERE secret_id = ?').run(id);
  if (sharing.with !== 'chosen') return;
  const add = prepared(db, 'INSERT INTO secret_shares (secret_id, user_id, group_id) VALUES (?, ?, ?)');
  for (const userId of new Set(sharing.userIds)) add.run(id, userId, null);
  for (const groupId of new Set(sharing.groupIds)) add.run(id, null, groupId);
}

interface Shared { with: SecretSharing['with']; chosen: PeopleAnswer }
/** Whether nobody can use it afterwards who couldn't before. A member of a group that had it doesn't count as less than the group. */
export function isNarrower(before: Shared, after: SecretSharing): boolean {
  if (after.with === 'maker' || before.with === 'everybody') return true;
  return after.with === 'chosen' && before.with === 'chosen' && isPart(after.userIds, before.chosen.users) && isPart(after.groupIds, before.chosen.groups);
}
export const isPart = (ids: readonly string[], of: readonly { id: string }[]): boolean => ids.every((id) => of.some((one) => one.id === id));
