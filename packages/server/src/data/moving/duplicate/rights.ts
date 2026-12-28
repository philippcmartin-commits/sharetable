import { AppError, BASE_LIMITS, COMPUTED_TYPES, newId, phrase, TOO_MANY_FIELDS } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { createAccessStore } from '../../access/store.ts';
import type { AccessStore } from '../../access/store.ts';
import type { Gate } from '../../gate.ts';
import type { BaseSchema, LinkField } from '../../memory/schema.ts';
import { isReadable, needSources, seesAllRecords, sourcesOf } from '../../structure/reach.ts';
import { fieldIn, needPlace, needWholeTable, notAllowed, openTable } from '../../structure/request.ts';
import type { Builder, OpenTable, StructureContext } from '../../structure/request.ts';
import { limitsOf } from '../../syncs/limits.ts';
import type { Renewal } from '../parcel/renew.ts';

export interface TablePlace { baseId: Id<'base'>; tableId: Id<'table'> }

/**
 * Whoever copies a table must see everything in it, or the copy would lose something without a word, or tell them what is closed to them. Ask at once and
 * again when the copy is about to open, each time with a new gate.
 */
export function needTableCopy(context: StructureContext, builder: Builder, { baseId, tableId }: TablePlace, withRecords: boolean): OpenTable {
  const { gate } = builder;
  // First whether they know the table at all.
  const open = openTable(context, builder, baseId, tableId, 'schema.manage');
  const base = { level: 'base', id: baseId } as const;
  if (!builder.may('schema.manage', base)) throw notAllowed(phrase('A copy is a new table, and you cannot add tables to this base'));
  needPlace(builder, 'schema.manage', base);
  const { schema, table, access } = open;
  if (!table.fields.every((field) => isReadable(gate, schema, field.id))) throw notAllowed(phrase('You do not see every field of this table, so you cannot copy it'));
  if (!seesAllRecords(gate, tableId)) throw notAllowed(phrase('You see only some records of this table, so you cannot copy it'));
  // The copy of a table of another base takes no new records, but a duplicate of it is an ordinary table.
  const mayAdd = access.permissions.has('record.create') || (limitsOf(context.db, tableId) !== null && builder.may('record.create', { level: 'table', id: tableId }));
  if (withRecords && !mayAdd) throw notAllowed(phrase('Your role does not allow you to add records here. Copy the table without them'));
  for (const field of table.fields) {
    try { needSources(gate, schema, sourcesOf(schema, field), new Set()); } catch (error) {
      if (error instanceof AppError) throw notAllowed(phrase('The field “{name}” draws on something you cannot see, so you cannot copy this table', { name: field.name }));
      throw error;
    }
    if (field.type === 'link' && field.options.tableId !== tableId) needLinkedTable(gate, schema, field);
  }
  // Asked here, because otherwise a large copy would fail only when it is complete.
  const [all, computed] = [[...schema.fields.values()], (fields: readonly Field[]) => fields.filter(({ type }) => COMPUTED_TYPES.has(type)).length];
  const reverse = table.fields.filter((field) => field.type === 'link' && field.options.tableId !== tableId && field.options.reverseFieldId !== null).length;
  if (all.length + table.fields.length + reverse > BASE_LIMITS.fields || (computed(table.fields) > 0 && computed(all) + computed(table.fields) > BASE_LIMITS.computed)) throw new AppError('conflict', TOO_MANY_FIELDS);
  return open;
}
export function needFieldCopy(context: StructureContext, builder: Builder, { baseId, tableId, fieldId }: TablePlace & { fieldId: Id<'field'> }): Field {
  const open = openTable(context, builder, baseId, tableId, 'schema.manage');
  const field = fieldIn(open, fieldId);
  needWholeTable(open);
  if (!open.access.permissions.has('record.read')) throw notAllowed();
  if (field.type === 'link') needLinkedTable(builder.gate, open.schema, field);
  if (field.type === 'attachment' && open.access.withoutFiles) throw notAllowed(phrase('This token may not add files here, and a copy of this field would have files of its own'));
  return field;
}
/** A copied link gets a field of its own on the other side, if the original has one there. */
function needLinkedTable(gate: Gate, schema: BaseSchema, link: LinkField): void {
  const { tableId, reverseFieldId } = link.options;
  const { permissions } = gate.table(tableId);
  if (reverseFieldId === null ? permissions.has('record.read') : permissions.has('schema.manage') && isReadable(gate, schema, reverseFieldId)) return;
  throw notAllowed(phrase('The field “{name}” links to a table that you cannot change, and a copy of it would need a new field there', { name: link.name }));
}

/** Rules of today, whatever they were when the copying began. In the transaction that opens the copies. `fields`: from the old ID to the new one. */
export function copyFieldRules(db: Database, fields: ReadonlyMap<Id<'field'>, Id<'field'>>, tables: Iterable<Id<'table'>>, store: AccessStore = createAccessStore(db)): void {
  for (const tableId of new Set(tables)) for (const rule of store.fieldRulesOf(tableId)) {
    const fieldId = fields.get(rule.fieldId);
    if (fieldId) store.saveFieldRule({ ...rule, id: newId('rule'), fieldId });
  }
}
interface TableRights { from: Id<'table'>; to: Id<'table'>; renewal: Renewal; by: Id<'user'>; now: string }
/** Rules about records, roles and separate permissions of the table itself. What comes from the base counts for the copy anyway. */
export function copyTableRights(db: Database, { from, to, renewal, by, now }: TableRights): void {
  const store = createAccessStore(db);
  const [old, scope] = [{ level: 'table', id: from }, { level: 'table', id: to }] as const;
  for (const rule of store.recordRulesOf(from)) {
    knowCopiedRecords(db, renewal, to, rule.records);
    store.saveRecordRule({ ...rule, id: newId('rule'), tableId: to, records: renewal.inside(rule.records) });
  }
  for (const grant of store.roleGrantsAt(old)) store.saveRoleGrant({ ...grant, id: newId('grant'), scope }, by, now);
  for (const grant of store.separateGrantsAt(old)) store.saveSeparateGrant({ ...grant, id: newId('grant'), scope }, by, now);
}
/** Settings can name records of the table itself. In the copy they mean the copies. */
export function knowCopiedRecords(db: Database, renewal: Renewal, to: Id<'table'>, settings: unknown): void {
  const isThere = db.prepare('SELECT 1 FROM records WHERE id = ? AND table_id = ?');
  renewal.knowRecordsIn(JSON.stringify(settings), (old) => isThere.get(renewal.id('record', old), to) !== undefined);
}
