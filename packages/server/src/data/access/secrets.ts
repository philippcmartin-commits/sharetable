import type { Id } from '@toastable/shared';
import type { Statements } from './statements.ts';

/** Secrets of scripts, as far as being in a group gives the use of them (decision 024). */
export function secretQueries(sql: Statements) {
  return {
    /** Bases with a secret that is shared with one of these groups, or with `sharedWith` alone. `isShared`: each of those secrets is also shared with this person in these other groups, or made by them. */
    basesOfSharedSecrets: (groupIds: readonly Id<'group'>[], userId: Id<'user'> | null, ownGroupIds: readonly Id<'group'>[], sharedWith: Id<'user'> | null = null): { id: Id<'base'>; isShared: boolean }[] =>
      sql.all(`SELECT s.base_id AS id, min(s.created_by IS ?2 OR EXISTS (SELECT 1 FROM secret_shares own
          WHERE own.secret_id = s.id AND (own.user_id = ?2 OR own.group_id IN (SELECT value FROM json_each(?3))))) AS is_shared
        FROM secret_shares g JOIN secrets s ON s.id = g.secret_id WHERE (g.group_id IN (SELECT value FROM json_each(?1)) OR g.user_id = ?4) AND s.shared = 'chosen' GROUP BY s.base_id ORDER BY id`,
      JSON.stringify(groupIds), userId, JSON.stringify(ownGroupIds), sharedWith).map((row) => ({ id: row['id'] as Id<'base'>, isShared: userId !== null && row['is_shared'] === 1 })),
  };
}
