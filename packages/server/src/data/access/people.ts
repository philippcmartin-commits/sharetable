import type { Id } from '@toastable/shared';
import { CHOSEN_TABLES, chosenTables } from '../accounts/chosenTables.ts';
import type { Row, Statements } from './statements.ts';
import type { AccessToken, RoleRef, UserStatus } from './rows.ts';

const ids = <T>(rows: Row[]): T[] => rows.map((row) => row['id'] as T);
const named = <T>(rows: Row[]): { id: T; name: string }[] => rows.map((row) => ({ id: row['id'] as T, name: String(row['name']) }));

/** Users, groups and tokens, as far as access needs them. */
export function peopleQueries(sql: Statements) {
  return {
    /** null: no such user. */
    userStatus: (id: Id<'user'>): UserStatus | null => (sql.one('SELECT status FROM users WHERE id = ?', id)?.['status'] as UserStatus | undefined) ?? null,
    /** Not for an account that was set up for somebody who hasn't come yet. */
    canEnter: (id: Id<'user'>): boolean => sql.one("SELECT 1 AS found FROM users WHERE id = ?1 AND status = 'active' AND (password_hash <> '' OR EXISTS (SELECT 1 FROM sso_ties WHERE user_id = ?1))", id) !== undefined,
    activeUsers: (): Id<'user'>[] => ids(sql.all("SELECT id FROM users WHERE status = 'active' ORDER BY id")),
    /** With names, by name. Only for lists to choose from. */
    namedUsers: (): { id: Id<'user'>; name: string }[] => named(sql.all("SELECT id, name FROM users WHERE status = 'active' ORDER BY name COLLATE NOCASE, id")),
    namedGroups: (): { id: Id<'group'>; name: string }[] => named(sql.all('SELECT id, name FROM groups ORDER BY name, id')),
    groupExists: (id: Id<'group'>): boolean => sql.one('SELECT 1 AS found FROM groups WHERE id = ?', id) !== undefined,
    groupsOf: (id: Id<'user'>): Id<'group'>[] => ids(sql.all('SELECT group_id AS id FROM group_members WHERE user_id = ? ORDER BY group_id', id)),
    /** Suspended members too, without removed ones. */
    membersOf: (id: Id<'group'>): Id<'user'>[] => ids(sql.all(
      "SELECT u.id AS id FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND u.status <> 'removed' ORDER BY u.id", id,
    )),
    /** Only those who can have other rights than the group by itself: through another group, a role or permission of their own, or a rule that names them. */
    membersWithMore: (id: Id<'group'>): Id<'user'>[] => ids(sql.all(
      `SELECT m.user_id AS id FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND u.status = 'active' AND (
         EXISTS (SELECT 1 FROM group_members o WHERE o.user_id = m.user_id AND o.group_id <> m.group_id)
         OR m.user_id IN (SELECT principal_id FROM role_grants WHERE principal_type = 'user' UNION SELECT principal_id FROM separate_grants WHERE principal_type = 'user'
           UNION SELECT principal_id FROM record_rules WHERE principal_type = 'user')) ORDER BY m.user_id`, id,
    )),
    /** Open invites that bring a role of their own on this interface. */
    invitedTo: (id: Id<'interface'>, now: string): { id: Id<'invite'>; role: RoleRef }[] => sql.all(
      "SELECT id, role FROM account_links WHERE interface_id = ? AND role IS NOT NULL AND kind = 'invite' AND used_at IS NULL AND expires_at > ? ORDER BY id", id, now,
    ).map((row) => ({ id: row['id'] as Id<'invite'>, role: row['role'] as RoleRef })),
    token(id: Id<'token'>): AccessToken | null {
      const row = sql.one('SELECT user_id, can_write, can_write_scripts FROM api_tokens WHERE id = ?', id);
      if (!row) return null;
      return {
        userId: row['user_id'] as Id<'user'>, canWrite: row['can_write'] === 1, canWriteScripts: row['can_write_scripts'] === 1,
        baseIds: ids(sql.all('SELECT base_id AS id FROM api_token_bases WHERE token_id = ?', id)),
        tables: chosenTables(sql.all(CHOSEN_TABLES, id)),
      };
    },
  };
}
