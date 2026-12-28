import { AppError, newId, phrase, t } from '@sharetable/shared';
import type { Field, FieldDefault, FieldInput, Id, SavedField } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { planOf } from '../calculation/plan.ts';
import type { Gate } from '../gate.ts';
import { loadSchema } from '../memory/schema.ts';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { needNotSynced } from '../syncs/limits.ts';
import { fillModified } from './convert.ts';
import { namesFor, settleDefault } from './defaults.ts';
import { isReadable, needRuleRights, needSources, sourcesOf, warningsFor } from './reach.ts';
import { fieldIn, freeName, needFreeName, nextPosition, notAllowed, openTable } from './request.ts';
import type { Builder, StructureContext } from './request.ts';
import { settleField } from './settle.ts';
import type { Settling } from './settle.ts';

export interface FieldPlace { baseId: Id<'base'>; tableId: Id<'table'>; fieldId: Id<'field'> }

/** What `settleField` may know. `fresh`: fields made in the same request, which the gate doesn't know yet. */
export function settlingFor(db: Database, gate: Gate, schema: BaseSchema, tableId: Id<'table'>, id: Id<'field'>, before: Field | null, fresh: ReadonlySet<Id<'field'>>): Settling {
  return {
    db, schema, tableId, id, before,
    seen: (one) => (fresh.has(one) || isReadable(gate, schema, one) ? schema.fields.get(one) : undefined),
    // A table made in the same request has fresh fields only.
    opens: (one) => one === tableId || (schema.tables.get(one)?.fields ?? []).some((field) => fresh.has(field.id)) || gate.table(one).permissions.has('record.read'),
  };
}
export const freshSchema = (db: Database, baseId: Id<'base'>): BaseSchema => {
  const schema = loadSchema(db, baseId);
  if (!schema) throw new Error(`Base ${baseId} is gone`);
  return schema;
};

export function insertField(db: Database, field: Field, now: string, begins: FieldDefault | null = null): void {
  prepared(db, 'INSERT INTO fields (id, table_id, name, description, type, options, default_value, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(field.id, field.tableId, field.name, field.description, field.type, JSON.stringify(field.options), begins && JSON.stringify(begins), nextPosition(db, 'fields', field.tableId), now);
}
export const writeField = (db: Database, field: Field): void => {
  prepared(db, `UPDATE fields SET name = ?1, description = ?2, type = ?3, options = ?4,
    defined_after = CASE WHEN type = ?3 AND options = ?4 THEN defined_after ELSE (SELECT coalesce(max(seq), 0) FROM events) END WHERE id = ?5`)
    .run(field.name, field.description, field.type, JSON.stringify(field.options), field.id);
};

/** Adds the field on the other side of a link and returns the link that knows it. */
export function addReverse(db: Database, gate: Gate, link: LinkField, now: string, isFresh = false): LinkField {
  const { tableId: other } = link.options;
  // The own table was checked already, and one that was just made isn't known to the gate.
  if (!isFresh && other !== link.tableId && !gate.table(other).permissions.has('schema.manage')) {
    throw notAllowed(phrase('You cannot add a field to the linked table. Make the link without a field on the other side'));
  }
  const own = String(prepared(db, 'SELECT name FROM tables WHERE id = ?').get(link.tableId)?.['name']);
  const reverse: LinkField = {
    id: newId('field'), tableId: other, name: freeName(db, 'fields', other, own), description: '', type: 'link',
    options: { tableId: link.tableId, reverseFieldId: link.id, side: 'to', single: false },
  };
  insertField(db, reverse, now);
  const known: LinkField = { ...link, options: { ...link.options, reverseFieldId: reverse.id } };
  writeField(db, known);
  return known;
}

/** The other table gets a field with the name of this one, and there can be people who may open only that table. */
export function nameWarnings(db: Database, before: Field | null, after: Field): string[] {
  if (after.type !== 'link' || !after.options.reverseFieldId || (before?.type === 'link' && before.options.reverseFieldId === after.options.reverseFieldId)) return [];
  const hasOwnRoles = prepared(db, "SELECT 1 FROM role_grants WHERE scope_level = 'table' AND scope_id IN (?, ?) LIMIT 1").get(after.tableId, after.options.tableId);
  return hasOwnRoles ? [t('Some people can open only one of the two tables. The new field in the other one tells them the name of this one.')] : [];
}

/** Makes one field inside an open structure change. */
export function createFieldIn(db: Database, gate: Gate, place: Omit<FieldPlace, 'fieldId'>, input: FieldInput, now: string, fresh: ReadonlySet<Id<'field'>> = new Set()): SavedField {
  const { baseId, tableId } = place;
  const id = newId('field');
  needFreeName(db, 'fields', tableId, input.name);
  const schema = freshSchema(db, baseId);
  const field = settleField(settlingFor(db, gate, schema, tableId, id, null, fresh), input);
  insertField(db, field, now, settleDefault(field, input.default, namesFor(db, gate, schema)));
  if (field.type === 'link' && (input.options as { withReverse: boolean }).withReverse) addReverse(db, gate, field, now, schema.tables.get(field.options.tableId)?.fields.every(({ id: one }) => fresh.has(one)));
  if (field.type === 'modifiedTime' || field.type === 'modifiedBy') fillModified(db, field);
  const saved = freshSchema(db, baseId).fields.get(id) ?? field;
  return { id, warnings: [...checkSaved(db, gate, baseId, field, fresh), ...nameWarnings(db, null, saved)] };
}

/** For a field that names the records from now on. Links to them show it, and it may show links, so this can close a circle. */
export function needCalculable(db: Database, baseId: Id<'base'>, fieldId: Id<'field'>): void {
  const { graph, formulas } = planOf(freshSchema(db, baseId));
  if (graph.circular.has(fieldId)) throw new AppError('invalidValue', 'This field shows links to records whose names need this one again', { path: ['primaryFieldId'] });
  if (typeof formulas.get(fieldId) === 'string') throw new AppError('invalidValue', 'This formula has an error, so it cannot name the records', { path: ['primaryFieldId'] });
}

/** Once the field is in the database: it must not need itself, and its maker must see all it draws on. */
export function checkSaved(db: Database, gate: Gate, baseId: Id<'base'>, field: Field, fresh: ReadonlySet<Id<'field'>> = new Set()): string[] {
  const schema = freshSchema(db, baseId);
  if (planOf(schema).graph.circular.size > 0 && planOf(schema).graph.circular.has(field.id)) throw new AppError('invalidValue', 'This field would need its own result', { path: ['options'] });
  const sources = sourcesOf(schema, field);
  needSources(gate, schema, sources, fresh);
  return warningsFor(db, sources);
}

export function createField(context: StructureContext, builder: Builder, place: Omit<FieldPlace, 'fieldId'>, input: FieldInput): SavedField {
  const { gate } = builder;
  openTable(context, builder, place.baseId, place.tableId, 'schema.manage');
  return context.store.structure(place.baseId, (db, now) => ({ value: createFieldIn(db, gate, place, input, now) }), gate.userId);
}

/** To the trash. Both ends of a link go together, because one alone means nothing. */
export function removeField(context: StructureContext, builder: Builder, { baseId, tableId, fieldId }: FieldPlace): void {
  const { gate } = builder;
  const open = openTable(context, builder, baseId, tableId, 'schema.manage');
  const field = fieldIn(open, fieldId);
  if (open.table.primaryFieldId === fieldId) throw new AppError('conflict', 'This field names the records. Choose another one for that first');
  const reverse = field.type === 'link' && field.options.reverseFieldId ? open.schema.fields.get(field.options.reverseFieldId) : undefined;
  if (reverse) needOtherSide(gate, open.schema, reverse);
  const gone = reverse ? [fieldId, reverse.id] : [fieldId];
  needNotSynced(context.db, reverse ? [field, reverse] : [field]);
  needRuleRights(context.db, gate, open.schema, gone);
  context.store.structure(baseId, (db, now) => {
    for (const id of gone) prepared(db, 'UPDATE fields SET deleted_at = ? WHERE id = ?').run(now, id);
    return { value: undefined, way: 'gone' };
  }, gate.userId);
}

/** A change of a link also changes the field in the other table. */
export function needOtherSide(gate: Gate, schema: BaseSchema, reverse: Field): void {
  const access = gate.table(reverse.tableId);
  if (!access.permissions.has('schema.manage') || !isReadable(gate, schema, reverse.id)) throw notAllowed(phrase('This also changes a field in the linked table, which you cannot change'));
}
