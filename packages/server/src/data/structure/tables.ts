import { AppError, COMPUTED_TYPES, NAMING_TYPES, newId, t } from '@sharetable/shared';
import type { BodyOf, CreatedTable, Id, ViewConfig } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { warningsAbout } from '../automations/uses.ts';
import { linkWarnings } from '../viewLinks/warnings.ts';
import { needAbove } from './above.ts';
import { createFieldIn, freshSchema, needCalculable } from './fields.ts';
import { needRuleRights } from './reach.ts';
import { fieldIn, missing, needFreeName, needPlace, nextPosition, openTable } from './request.ts';
import type { Builder, StructureContext } from './request.ts';

const FIRST_VIEW: ViewConfig = { type: 'grid', filter: null, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' };

/** The first field names the records. The table starts with one shared view. */
export function createTable(context: StructureContext, builder: Builder, baseId: Id<'base'>, input: BodyOf<'createTable'>): CreatedTable {
  needPlace(builder, 'schema.manage', { level: 'base', id: baseId });
  if (!context.store.memory.schema(baseId)) throw missing();
  if (!NAMING_TYPES.has(input.fields[0]!.type)) throw new AppError('invalidValue', 'The first field names the records, so it needs a type with a text of its own', { path: ['fields', 0] });
  return context.store.structure(baseId, (db, now) => ({ value: createTableIn(db, builder.gate, baseId, input, now) }), builder.gate.userId);
}
/** Makes one table inside an open structure change. */
export function createTableIn(db: Database, gate: Gate, baseId: Id<'base'>, input: BodyOf<'createTable'>, now: string): CreatedTable {
  needFreeName(db, 'tables', baseId, input.name);
  const id = newId('table');
  prepared(db, 'INSERT INTO tables (id, base_id, name, description, position, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, baseId, input.name, input.description, nextPosition(db, 'tables', baseId), now);
  const fieldIds: Id<'field'>[] = [];
  const warnings: string[] = [];
  // Calculated fields come after the ones they can read.
  const order = input.fields.map((field, index) => ({ field, index })).sort((a, b) => Number(COMPUTED_TYPES.has(a.field.type)) - Number(COMPUTED_TYPES.has(b.field.type)) || a.index - b.index);
  for (const { field, index } of order) {
    try {
      const saved = createFieldIn(db, gate, { baseId, tableId: id }, field, now, new Set(fieldIds.filter(Boolean)));
      fieldIds[index] = saved.id;
      warnings.push(...saved.warnings);
    } catch (error) {
      if (error instanceof AppError) throw new AppError(error.code, error.said, { path: ['fields', index, ...(error.path ?? [])] });
      throw error;
    }
  }
  fieldIds.forEach((fieldId, index) => prepared(db, 'UPDATE fields SET position = ? WHERE id = ?').run(index + 1, fieldId));
  prepared(db, 'UPDATE tables SET primary_field_id = ? WHERE id = ?').run(fieldIds[0]!, id);
  return { id, fieldIds, viewId: insertView(db, id, now), warnings: [...new Set(warnings)] };
}
/** Its name is in the language of whoever makes the table. */
export function insertView(db: Database, tableId: Id<'table'>, now: string): Id<'view'> {
  const id = newId('view');
  prepared(db, "INSERT INTO views (id, table_id, name, type, config, position, created_at) VALUES (?, ?, ?, 'grid', ?, 1, ?)").run(id, tableId, t('All records'), JSON.stringify(FIRST_VIEW), now);
  return id;
}

export function updateTable(context: StructureContext, builder: Builder, baseId: Id<'base'>, tableId: Id<'table'>, change: BodyOf<'updateTable'>): { warnings: string[] } {
  const open = openTable(context, builder, baseId, tableId, 'schema.manage');
  const { primaryFieldId, name, description } = change;
  if (primaryFieldId !== undefined) {
    const field = fieldIn(open, primaryFieldId);
    if (!NAMING_TYPES.has(field.type)) throw new AppError('invalidValue', 'This field has no text of its own that could name a record', { path: ['primaryFieldId'] });
    // Rules can read names of linked records.
    const old = open.table.primaryFieldId;
    if (old !== primaryFieldId) needRuleRights(context.db, builder.gate, open.schema, old ? [old, primaryFieldId] : [primaryFieldId]);
  }
  return context.store.structure(baseId, (db) => {
    const warnings: string[] = [];
    if (name !== undefined) needFreeName(db, 'tables', baseId, name, tableId);
    if (name !== undefined && name !== open.table.name) warnings.push(...warningsAbout(db, builder, baseId, { ids: [tableId], names: [open.table.name] }, 'renamed'));
    prepared(db, 'UPDATE tables SET name = coalesce(?, name), description = coalesce(?, description), primary_field_id = coalesce(?, primary_field_id) WHERE id = ?')
      .run(name ?? null, description ?? null, primaryFieldId ?? null, tableId);
    if (primaryFieldId !== undefined && primaryFieldId !== open.table.primaryFieldId) {
      needCalculable(db, baseId, primaryFieldId);
      const schema = freshSchema(db, baseId);
      warnings.push(...needAbove(db, builder.gate, schema, new Set(linksOf(schema, tableId).filter((link) => link.options.tableId === tableId).map((link) => link.id)), { onlyNames: true }));
      const { shown, leftOut } = linkWarnings(context.store, builder, open.schema, schema);
      warnings.push(...shown, ...leftOut);
    }
    return { value: { warnings } };
  }, builder.gate.userId);
}

/** All links that need this table, from both sides. */
const linksOf = (schema: BaseSchema, id: Id<'table'>): LinkField[] => [...schema.fields.values()].filter((field) => field.type === 'link').filter((field) => field.tableId === id || field.options.tableId === id);

/**
 * Its records, fields and views stay as they are and come back with it. Its links go to the trash at the same moment, on both sides,
 * because a link without its table is of no use to anyone. By that time `restoreTable` finds them again.
 */
export function removeTable(context: StructureContext, builder: Builder, baseId: Id<'base'>, tableId: Id<'table'>): void {
  const { schema, table } = openTable(context, builder, baseId, tableId, 'schema.manage');
  const links = linksOf(schema, tableId);
  needRuleRights(context.db, builder.gate, schema, [...table.fields, ...links].map((field) => field.id), tableId);
  context.store.structure(baseId, (db, now) => {
    for (const link of links) prepared(db, 'UPDATE fields SET deleted_at = ? WHERE id = ?').run(now, link.id);
    prepared(db, 'UPDATE tables SET deleted_at = ? WHERE id = ?').run(now, tableId);
    return { value: undefined, way: 'gone' };
  }, builder.gate.userId);
}
