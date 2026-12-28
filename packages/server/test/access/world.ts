import { newId } from '@sharetable/shared';
import type { Actor, ChosenTable, FieldAccess, FieldType, FilterGroup, Id, Permission, RolePermission, Scope, ScopedPermission } from '@sharetable/shared';
import { createAccessChanges } from '../../src/access/changes/index.ts';
import type { RecordMatches } from '../../src/access/explain.ts';
import { createAccessService } from '../../src/access/service.ts';
import type { RoleRef, RulePrincipal } from '../../src/data/access/rows.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { openDatabase } from '../../src/db/open.ts';

/** Invented workspaces, people and rules in a database in memory. Written directly, so a test does not depend on the code it checks. */
export type Someone = Id<'user'> | Id<'group'>;
export const NOW = '2026-12-25T12:00:00.000Z';
export const everyone: RulePrincipal = { type: 'everyone' };
export const byRole = (id: RoleRef): RulePrincipal => ({ type: 'role', id });
export const principal = (id: Someone) => (id.startsWith('grp') ? { type: 'group', id: id as Id<'group'> } as const : { type: 'user', id: id as Id<'user'> } as const);
export const signedIn = (userId: Id<'user'>): Actor => ({ kind: 'user', userId, sessionId: newId('session') });
export const viewAs = (userId: Id<'user'>, as: Id<'user'>, baseId: Id<'base'>): Actor => ({ kind: 'user', userId, sessionId: newId('session'), viewingAs: { userId: as, baseId } });
export const is = (fieldId: Id<'field'>, value: unknown): FilterGroup => ({ match: 'all', items: [{ fieldId, operator: 'is', value: value as string }] });

export function createWorld(recordMatches: RecordMatches = () => false) {
  const db = openDatabase(':memory:');
  const run = (sql: string, ...values: (string | number | null)[]): void => { db.prepare(sql).run(...values); };
  const store = createAccessStore(db);
  const service = createAccessService({ store, recordMatches });
  const changes = createAccessChanges({ store, now: () => new Date(NOW) });

  const workspace = (): Extract<Scope, { level: 'workspace' }> => {
    const id = newId('workspace');
    run('INSERT INTO workspaces (id, name, position, created_at) VALUES (?, ?, 1, ?)', id, id, NOW);
    return { level: 'workspace', id };
  };
  const base = (inside: { id: Id<'workspace'> }): Extract<Scope, { level: 'base' }> => {
    const id = newId('base');
    run("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, 'UTC', 1, ?)", id, inside.id, id, NOW);
    return { level: 'base', id };
  };
  const field = (table: { id: Id<'table'> }, type: FieldType = 'text', options: unknown = {}): Id<'field'> => {
    const id = newId('field');
    run('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)', id, table.id, id, type, JSON.stringify(options), NOW);
    return id;
  };
  const table = (inside: { id: Id<'base'> }): Extract<Scope, { level: 'table' }> => {
    const id = newId('table');
    run('INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, ?, ?, 1, ?)', id, inside.id, id, NOW);
    return { level: 'table', id };
  };
  const interfaceIn = (inside: { id: Id<'base'> }): Extract<Scope, { level: 'interface' }> => {
    const id = newId('interface');
    run('INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, ?, 1, ?)', id, inside.id, id, NOW);
    return { level: 'interface', id };
  };
  const page = (inside: { id: Id<'interface'> }, published: unknown, draft: unknown = published ?? {}): Id<'page'> => {
    const id = newId('page');
    run('INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?, ?, ?, 1, ?, ?, ?)', id, inside.id, id, JSON.stringify(draft), published === null ? null : JSON.stringify(published), NOW);
    return id;
  };
  const record = (inside: { id: Id<'table'> }): Id<'record'> => {
    const id = newId('record');
    run("INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, 1, '{}', ?, ?)", id, inside.id, NOW, NOW);
    return id;
  };

  const user = (status = 'active'): Id<'user'> => {
    const id = newId('user');
    run('INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, `${id}@example.com`, id, 'x', status, NOW);
    return id;
  };
  const join = (groupId: Id<'group'>, userId: Id<'user'>): void => run('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', groupId, userId);
  const leave = (groupId: Id<'group'>, userId: Id<'user'>): void => run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId);
  const group = (...members: Id<'user'>[]): Id<'group'> => {
    const id = newId('group');
    run('INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)', id, id, NOW);
    members.forEach((userId) => join(id, userId));
    return id;
  };
  const role = (rank: number, permissions: readonly ScopedPermission[]): Id<'role'> => {
    const id = newId('role');
    run('INSERT INTO custom_roles (id, name, rank, permissions) VALUES (?, ?, ?, ?)', id, id, rank, JSON.stringify(permissions));
    return id;
  };
  const grant = (who: Someone, scope: Scope, roleRef: RoleRef): Id<'grant'> => {
    const id = newId('grant');
    run('INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, principal(who).type, who, scope.level, scope.id, roleRef, NOW);
    return id;
  };
  const permit = (who: Someone, scope: Scope | null, permission: Permission): Id<'grant'> => {
    const id = newId('grant');
    run('INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, principal(who).type, who, scope?.level ?? 'installation', scope?.id ?? '', permission, NOW);
    return id;
  };
  const named = (who: RulePrincipal | Someone): [string, string] => {
    const whom = typeof who === 'string' ? principal(who) : who;
    return [whom.type, whom.type === 'everyone' ? '' : whom.id];
  };
  const fieldRule = (who: RulePrincipal | Someone, fieldId: Id<'field'>, access: FieldAccess): Id<'rule'> => {
    const id = newId('rule');
    run('INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, ?, ?, ?, ?)', id, ...named(who), fieldId, access);
    return id;
  };
  const recordRule = (who: RulePrincipal | Someone, inside: { id: Id<'table'> }, records: unknown): Id<'rule'> => {
    const id = newId('rule');
    run('INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, ?, ?, ?, ?)', id, ...named(who), inside.id, JSON.stringify(records));
    return id;
  };
  const token = (userId: Id<'user'>, baseIds: Id<'base'>[], canWrite: boolean, tables?: ChosenTable[]): Extract<Actor, { kind: 'token' }> => {
    const tokenId = newId('token');
    run('INSERT INTO api_tokens (id, user_id, name, secret_hash, can_write, created_at) VALUES (?, ?, ?, ?, ?, ?)', tokenId, userId, 't', tokenId, canWrite ? 1 : 0, NOW);
    baseIds.forEach((id) => run('INSERT INTO api_token_bases (token_id, base_id) VALUES (?, ?)', tokenId, id));
    tables?.forEach(({ tableId, rights }) => run('INSERT INTO api_token_tables (token_id, table_id, rights) VALUES (?, ?, ?)', tokenId, tableId, JSON.stringify(rights)));
    return { kind: 'token', userId, tokenId, baseIds, canWrite, ...(tables ? { tables } : {}) };
  };
  const TRASH = { workspace: 'workspaces', base: 'bases', table: 'tables', interface: 'interfaces', field: 'fields', page: 'pages', record: 'records' } as const;
  const trash = (kind: keyof typeof TRASH, id: string): void => run(`UPDATE ${TRASH[kind]} SET deleted_at = ? WHERE id = ?`, NOW, id);
  const setStatus = (userId: Id<'user'>, status: string): void => run('UPDATE users SET status = ? WHERE id = ?', status, userId);
  const setPrimary = (inside: { id: Id<'table'> }, fieldId: Id<'field'>): void => run('UPDATE tables SET primary_field_id = ? WHERE id = ?', fieldId, inside.id);

  const can = (who: Id<'user'> | Actor, permission: Permission, scope: Scope | null): boolean => service.can(typeof who === 'string' ? signedIn(who) : who, permission, scope).allowed;
  const count = (sql: string): number => Number(db.prepare(sql).get()?.['n']);
  return {
    db, run, store, service, changes, workspace, base, table, field, interfaceIn, page, record, user, group, join, leave, role, grant, permit,
    fieldRule, recordRule, token, trash, setStatus, setPrimary, can, count,
  };
}
export type World = ReturnType<typeof createWorld>;

/** One workspace with a base, a table with three fields and an interface. */
export function smallOffice(world: World) {
  const ws = world.workspace();
  const app = world.base(ws);
  const staff = world.table(app);
  const name = world.field(staff);
  const salary = world.field(staff, 'number', { precision: 0, allowNegative: false });
  const boss = world.field(staff, 'singleUser');
  world.setPrimary(staff, name);
  return { ws, app, staff, name, salary, boss, portal: world.interfaceIn(app) };
}

export const VIEWER: readonly RolePermission[] = ['record.read', 'view.personal'];

export interface SourceInput { fields: { fieldId: Id<'field'>; editable?: boolean; shown?: boolean }[]; filter?: FilterGroup | null; allow?: boolean }
export const source = (tableId: Id<'table'>, { fields, filter = null, allow = false }: SourceInput) => ({
  tableId, filter, sort: [], allowCreate: allow, allowDelete: allow, allowComments: allow, detailPageId: null,
  fields: fields.map((one) => ({ fieldId: one.fieldId, editable: one.editable ?? false, shown: one.shown ?? true, linkChoices: null })),
});
export const listPage = (tableId: Id<'table'>, input: SourceInput) => ({ type: 'list', source: source(tableId, input), layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [] });
