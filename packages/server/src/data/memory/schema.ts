import type { Field, FieldDefault, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from './statements.ts';

export type LinkField = Extract<Field, { type: 'link' }>;
export interface TableSchema {
  readonly id: Id<'table'>; readonly name: string; readonly primaryFieldId: Id<'field'> | null;
  /** In their order in the table. */ readonly fields: readonly Field[];
}
/** Tables and fields of a base without those in the trash. Never changed in place, so whoever holds one keeps a consistent picture. */
export interface BaseSchema {
  readonly id: Id<'base'>; readonly timeZone: string;
  /** It is still being built. Only whoever builds it gets to see this, see `Memory`. */ readonly isArriving: boolean;
  readonly tables: ReadonlyMap<Id<'table'>, TableSchema>;
  readonly fields: ReadonlyMap<Id<'field'>, Field>;
  /** What new records begin with. Beside the fields and not in them, so that nothing that describes a field tells it by accident. */ readonly defaults: ReadonlyMap<Id<'field'>, FieldDefault>;
}

/**
 * null: there is no such base, or it is in the trash. One that is arriving is found here, and `isArriving` says so.
 * `fromTrash`: these tables too, with the links that went to the trash together with them.
 */
export function loadSchema(db: Database, baseId: Id<'base'>, fromTrash: readonly Id<'table'>[] = []): BaseSchema | null {
  const base = prepared(db, `SELECT b.time_zone, b.arriving FROM bases b JOIN workspaces w ON w.id = b.workspace_id
    WHERE b.id = ? AND (b.deleted_at IS NULL OR b.arriving = 1) AND w.deleted_at IS NULL`).get(baseId);
  if (!base) return null;
  const back = JSON.stringify(fromTrash);
  const tableRows = prepared(db, `SELECT id, name, primary_field_id FROM tables
    WHERE base_id = ?1 AND (deleted_at IS NULL OR id IN (SELECT value FROM json_each(?2))) ORDER BY position, id`).all(baseId, back);
  const fieldRows = prepared(db, `SELECT f.id, f.table_id, f.name, f.description, f.type, f.options, f.default_value FROM fields f JOIN tables t ON t.id = f.table_id
    WHERE t.base_id = ?1 AND (t.deleted_at IS NULL OR t.id IN (SELECT value FROM json_each(?2)))
      AND f.arriving = 0 AND (f.deleted_at IS NULL OR f.deleted_at IN (SELECT deleted_at FROM tables WHERE id IN (SELECT value FROM json_each(?2)))) ORDER BY f.position, f.id`).all(baseId, back);
  const stored = fieldRows.map((row) => ({
    id: row['id'], tableId: row['table_id'], name: row['name'], description: row['description'], type: row['type'], options: JSON.parse(String(row['options'])) as unknown,
  }) as Field);
  const defaults = new Map(fieldRows.flatMap((row) => (row['default_value'] === null ? [] : [[row['id'] as Id<'field'>, JSON.parse(String(row['default_value'])) as FieldDefault] as const])));
  const existing = new Set<string>([...stored.map((field) => field.id), ...tableRows.map((row) => String(row['id']))]);
  // The trash hides both fields of a link, and a link to a table in the trash leads nowhere.
  const shown = Map.groupBy(stored.filter((field) => field.type !== 'link'
    || (existing.has(field.options.tableId) && (field.options.reverseFieldId === null || existing.has(field.options.reverseFieldId)))), (field) => field.tableId);
  return build({ id: baseId, timeZone: String(base['time_zone']), isArriving: base['arriving'] === 1, defaults }, tableRows.map((row) => ({
    id: row['id'] as Id<'table'>, name: String(row['name']), primaryFieldId: row['primary_field_id'] as Id<'field'> | null, fields: shown.get(row['id'] as Id<'table'>) ?? [],
  })));
}
const build = (base: Pick<BaseSchema, 'id' | 'timeZone' | 'isArriving' | 'defaults'>, tables: readonly TableSchema[]): BaseSchema => ({
  ...base, tables: new Map(tables.map((table) => [table.id, table])), fields: new Map(tables.flatMap((table) => table.fields).map((field) => [field.id, field])),
});

export const withField = (schema: BaseSchema, changed: Field): BaseSchema => build({ id: schema.id, timeZone: schema.timeZone, isArriving: schema.isArriving, defaults: schema.defaults },
  [...schema.tables.values()].map((table) => (table.id === changed.tableId ? { ...table, fields: table.fields.map((field) => (field.id === changed.id ? changed : field)) } : table)));

export const linkFieldsOf = (table: TableSchema): LinkField[] => table.fields.filter((field) => field.type === 'link');
/** Link fields of any table of the base that point to this table, also those without a reverse field. */
export const linkFieldsTo = (schema: BaseSchema, tableId: Id<'table'>): LinkField[] =>
  [...schema.fields.values()].filter((field) => field.type === 'link').filter((field) => field.options.tableId === tableId);

/** By field. While this stays the same, the records in memory stay right. Names, formats and options of a select don't matter for them. */
export const shapeOf = (table: TableSchema): ReadonlyMap<Id<'field'>, string> => new Map(table.fields.map((field) => [field.id, JSON.stringify([field.type, field.type === 'link' ? field.options : 0])]));
