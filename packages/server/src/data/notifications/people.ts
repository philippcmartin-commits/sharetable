import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export const membersOf = (db: Database, groupIds: readonly Id<'group'>[]): Id<'user'>[] =>
  prepared(db, 'SELECT DISTINCT user_id FROM group_members WHERE group_id IN (SELECT value FROM json_each(?)) ORDER BY user_id').all(JSON.stringify(groupIds)).map((row) => row['user_id'] as Id<'user'>);
/** Those chosen by hand of whom there is no active account or no group any more. */
export const goneFrom = (db: Database, { userIds, groupIds }: { userIds: readonly Id<'user'>[]; groupIds: readonly Id<'group'>[] }): string[] =>
  prepared(db, "SELECT value AS id FROM json_each(?1) WHERE value NOT IN (SELECT id FROM users WHERE status = 'active') UNION ALL SELECT value FROM json_each(?2) WHERE value NOT IN (SELECT id FROM groups)")
    .all(JSON.stringify(userIds), JSON.stringify(groupIds)).map((row) => String(row['id']));
/** In the order of their names. An ID that nobody has is left out. */
export const namedPeople = (db: Database, ids: readonly Id<'user'>[]): { id: Id<'user'>; name: string; isActive: boolean }[] =>
  prepared(db, 'SELECT id, name, status FROM users WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name COLLATE NOCASE, id').all(JSON.stringify(ids))
    .map((row) => ({ id: row['id'] as Id<'user'>, name: String(row['name']), isActive: row['status'] === 'active' }));
