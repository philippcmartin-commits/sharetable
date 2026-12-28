import { newId } from '@sharetable/shared';
import type { Id, InstallationPermission } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

/** The little that accounts write to grants themselves. Everything else about them is in `data/access`. */
export function holdersOf(db: Database) {
  const grant = db.prepare(`INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_by, created_at)
    VALUES (?, 'user', ?, 'installation', '', ?, NULL, ?)`);
  const removals = ['role_grants', 'separate_grants', 'field_rules', 'record_rules'].map((table) => db.prepare(`DELETE FROM ${table} WHERE principal_type = ? AND principal_id = ?`));
  return {
    /** Only for the first admin. Everyone else gets it through the access rules. */
    grantInstallation(userId: Id<'user'>, permission: InstallationPermission, at: string): void { grant.run(newId('grant'), userId, permission, at); },
    /** Grants and rules that name this user or group. Call it only when the user or group itself goes. */
    removePrincipal(type: 'user' | 'group', id: Id<'user'> | Id<'group'>): void { for (const removal of removals) removal.run(type, id); },
  };
}
