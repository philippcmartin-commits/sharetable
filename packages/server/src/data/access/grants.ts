import type { Id, Scope } from '@sharetable/shared';
import type { Row, Statements } from './statements.ts';
import type { CustomRole, Principal, RoleGrant, SeparateGrant } from './rows.ts';

const principal = (row: Row): Principal => ({ type: row['principal_type'], id: row['principal_id'] }) as Principal;
const roleGrant = (row: Row): RoleGrant => ({
  id: row['id'] as Id<'grant'>, principal: principal(row), scope: { level: row['scope_level'], id: row['scope_id'] } as Scope, role: row['role'] as RoleGrant['role'],
});
const separateGrant = (row: Row): SeparateGrant => ({
  id: row['id'] as Id<'grant'>, principal: principal(row),
  scope: row['scope_level'] === 'installation' ? null : { level: row['scope_level'], id: row['scope_id'] } as Scope,
  permission: row['permission'] as SeparateGrant['permission'],
});
const customRole = (row: Row): CustomRole => ({
  id: row['id'] as Id<'role'>, name: row['name'] as string, rank: row['rank'] as number, permissions: JSON.parse(row['permissions'] as string) as string[],
});
/** The two columns that say where a separate permission applies. */
const place = (scope: Scope | null): [string, string] => (scope ? [scope.level, scope.id] : ['installation', '']);

const ROLE = 'SELECT id, principal_type, principal_id, scope_level, scope_id, role FROM role_grants';
const SEPARATE = 'SELECT id, principal_type, principal_id, scope_level, scope_id, permission FROM separate_grants';
const OF_PERSON = "WHERE (principal_type = 'user' AND principal_id = ?) OR (principal_type = 'group' AND principal_id IN (SELECT value FROM json_each(?)))";
const CUSTOM = 'SELECT id, name, rank, permissions FROM custom_roles';

/** Who has which role or separate permission where. Also returns grants on things in the trash; `place` in `places.ts` tells. */
export function grantQueries(sql: Statements) {
  return {
    /** Of the person and of these groups. userId null: only of the groups. */
    roleGrantsOf: (userId: Id<'user'> | null, groupIds: readonly Id<'group'>[]): RoleGrant[] => sql.all(`${ROLE} ${OF_PERSON}`, userId ?? '', JSON.stringify(groupIds)).map(roleGrant),
    separateGrantsOf: (userId: Id<'user'> | null, groupIds: readonly Id<'group'>[]): SeparateGrant[] =>
      sql.all(`${SEPARATE} ${OF_PERSON}`, userId ?? '', JSON.stringify(groupIds)).map(separateGrant),
    roleGrantsAt: (scope: Scope): RoleGrant[] => sql.all(`${ROLE} WHERE scope_level = ? AND scope_id = ? ORDER BY id`, scope.level, scope.id).map(roleGrant),
    separateGrantsAt: (scope: Scope | null): SeparateGrant[] => sql.all(`${SEPARATE} WHERE scope_level = ? AND scope_id = ? ORDER BY id`, ...place(scope)).map(separateGrant),
    roleGrantsWith: (role: string): RoleGrant[] => sql.all(`${ROLE} WHERE role = ? ORDER BY id`, role).map(roleGrant),
    roleGrant(id: string): RoleGrant | null { const row = sql.one(`${ROLE} WHERE id = ?`, id); return row ? roleGrant(row) : null; },
    separateGrant(id: string): SeparateGrant | null { const row = sql.one(`${SEPARATE} WHERE id = ?`, id); return row ? separateGrant(row) : null; },

    customRoles: (): CustomRole[] => sql.all(`${CUSTOM} ORDER BY rank, name`).map(customRole),
    customRole(id: string): CustomRole | null { const row = sql.one(`${CUSTOM} WHERE id = ?`, id); return row ? customRole(row) : null; },
    customRoleNamed(name: string): CustomRole | null { const row = sql.one(`${CUSTOM} WHERE name = ?`, name); return row ? customRole(row) : null; },
  };
}

export function grantChanges(sql: Statements) {
  return {
    /** One role per person or group and place. A second one replaces the first and keeps its ID. */
    saveRoleGrant: (grant: RoleGrant, by: Id<'user'>, at: string): void => sql.run(
      `INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (principal_type, principal_id, scope_level, scope_id) DO UPDATE SET role = excluded.role, created_by = excluded.created_by, created_at = excluded.created_at`,
      grant.id, grant.principal.type, grant.principal.id, grant.scope.level, grant.scope.id, grant.role, by, at,
    ),
    removeRoleGrant: (id: Id<'grant'>): void => sql.run('DELETE FROM role_grants WHERE id = ?', id),
    saveSeparateGrant: (grant: SeparateGrant, by: Id<'user'>, at: string): void => sql.run(
      `INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (principal_type, principal_id, scope_level, scope_id, permission) DO NOTHING`,
      grant.id, grant.principal.type, grant.principal.id, ...place(grant.scope), grant.permission, by, at,
    ),
    removeSeparateGrant: (id: Id<'grant'>): void => sql.run('DELETE FROM separate_grants WHERE id = ?', id),
    saveCustomRole: (role: CustomRole): void => sql.run(
      `INSERT INTO custom_roles (id, name, rank, permissions) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, rank = excluded.rank, permissions = excluded.permissions`,
      role.id, role.name, role.rank, JSON.stringify(role.permissions),
    ),
    removeCustomRole: (id: Id<'role'>): void => sql.run('DELETE FROM custom_roles WHERE id = ?', id),
  };
}
