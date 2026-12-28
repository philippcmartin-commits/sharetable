import type { FieldType, Id, Scope } from '@sharetable/shared';
import type { Row, Statements } from './statements.ts';
import type { AccessField, AccessPage, Place } from './rows.ts';

/** One constant query per level. `trashed` counts the trash marks of the thing and of everything above it. */
const PLACE: Record<Scope['level'], string> = {
  workspace: 'SELECT id AS workspace_id, NULL AS base_id, deleted_at IS NOT NULL AS trashed FROM workspaces WHERE id = ?',
  base: `SELECT w.id AS workspace_id, b.id AS base_id, (w.deleted_at IS NOT NULL) + (b.deleted_at IS NOT NULL) AS trashed
    FROM bases b JOIN workspaces w ON w.id = b.workspace_id WHERE b.id = ?`,
  table: `SELECT w.id AS workspace_id, b.id AS base_id, (w.deleted_at IS NOT NULL) + (b.deleted_at IS NOT NULL) + (t.deleted_at IS NOT NULL) AS trashed
    FROM tables t JOIN bases b ON b.id = t.base_id JOIN workspaces w ON w.id = b.workspace_id WHERE t.id = ?`,
  interface: `SELECT w.id AS workspace_id, b.id AS base_id, (w.deleted_at IS NOT NULL) + (b.deleted_at IS NOT NULL) + (i.deleted_at IS NOT NULL) AS trashed
    FROM interfaces i JOIN bases b ON b.id = i.base_id JOIN workspaces w ON w.id = b.workspace_id WHERE i.id = ?`,
};
const NAME: Record<Scope['level'], string> = {
  workspace: 'SELECT name FROM workspaces WHERE id = ?', base: 'SELECT name FROM bases WHERE id = ?', table: 'SELECT name FROM tables WHERE id = ?', interface: 'SELECT name FROM interfaces WHERE id = ?',
};
const FIELD = 'SELECT id, table_id, type, options, deleted_at IS NOT NULL AS trashed FROM fields';
const field = (row: Row): AccessField => ({
  id: row['id'] as Id<'field'>, tableId: row['table_id'] as Id<'table'>, type: row['type'] as FieldType,
  options: JSON.parse(row['options'] as string) as unknown, inTrash: row['trashed'] !== 0,
});
const ids = <T>(rows: Row[]): T[] => rows.map((row) => row['id'] as T);

/** Where things sit and what a table and a page consist of. */
export function placeQueries(sql: Statements) {
  return {
    /** null: does not exist. */
    place(scope: Scope): Place | null {
      const row = sql.one(PLACE[scope.level], scope.id);
      if (!row) return null;
      const baseId = row['base_id'] as Id<'base'> | null;
      const path: Scope[] = [{ level: 'workspace', id: row['workspace_id'] as Id<'workspace'> }];
      if (baseId) path.push({ level: 'base', id: baseId });
      if (scope.level === 'table' || scope.level === 'interface') path.push(scope);
      return { path, baseId, inTrash: row['trashed'] !== 0 };
    },
    fieldName: (id: Id<'field'>): string => String(sql.one('SELECT name FROM fields WHERE id = ?', id)?.['name'] ?? ''),
    nameOf: (scope: Scope): string => String(sql.one(NAME[scope.level], scope.id)?.['name'] ?? ''),
    /** With those in the trash. */ workspaces: (): Id<'workspace'>[] => ids(sql.all('SELECT id FROM workspaces ORDER BY id')),
    /** With those in the trash. */ basesOf: (workspaceId: Id<'workspace'>): Id<'base'>[] => ids(sql.all('SELECT id FROM bases WHERE workspace_id = ? ORDER BY id', workspaceId)),
    /** With those in the trash. */ tablesOf: (baseId: Id<'base'>): Id<'table'>[] => ids(sql.all('SELECT id FROM tables WHERE base_id = ? ORDER BY id', baseId)),
    /** With those in the trash. */ interfacesOf: (baseId: Id<'base'>): Id<'interface'>[] => ids(sql.all('SELECT id FROM interfaces WHERE base_id = ? ORDER BY id', baseId)),
    /** With those in the trash. */ fieldsOf: (tableId: Id<'table'>): AccessField[] => sql.all(`${FIELD} WHERE table_id = ? ORDER BY position, id`, tableId).map(field),
    /** Those that readers get, in their order. */
    publishedPages: (interfaceId: Id<'interface'>): Id<'page'>[] => ids(sql.all('SELECT id FROM pages WHERE interface_id = ? AND deleted_at IS NULL AND published IS NOT NULL ORDER BY position, id', interfaceId)),
    field(id: Id<'field'>): AccessField | null { const row = sql.one(`${FIELD} WHERE id = ?`, id); return row ? field(row) : null; },
    primaryField: (tableId: Id<'table'>): Id<'field'> | null => (sql.one('SELECT primary_field_id AS id FROM tables WHERE id = ?', tableId)?.['id'] as Id<'field'> | undefined) ?? null,
    /** The trash mark is only about the page itself; ask `place` about its interface. */
    page(id: Id<'page'>): AccessPage | null {
      const row = sql.one('SELECT interface_id, draft, published, deleted_at IS NOT NULL AS trashed FROM pages WHERE id = ?', id);
      if (!row) return null;
      const published = row['published'] as string | null;
      return {
        interfaceId: row['interface_id'] as Id<'interface'>, draft: JSON.parse(row['draft'] as string) as unknown,
        published: published === null ? null : JSON.parse(published) as unknown, inTrash: row['trashed'] !== 0,
      };
    },
    /** Table of a record that is not in the trash. */
    tableOfRecord: (id: Id<'record'>): Id<'table'> | null =>
      (sql.one('SELECT table_id AS id FROM records WHERE id = ? AND deleted_at IS NULL', id)?.['id'] as Id<'table'> | undefined) ?? null,
  };
}
