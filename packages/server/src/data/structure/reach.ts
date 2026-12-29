import { AppError, fieldsInFilter, isId, ruleFilterSchema, t, workedAs } from '@toastable/shared';
import type { Field, FilterGroup, Id } from '@toastable/shared';
import { fieldPlaces } from '../../formula/parse.ts';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import type { Gate } from '../gate.ts';
import { needsOf } from '../calculation/dependencies.ts';
import type { Need } from '../calculation/dependencies.ts';
import { planOf } from '../calculation/plan.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { Database } from '../../db/open.ts';

/** `tables`: all their records flow into the stored result, whoever looks at it. */
export interface Sources { fields: Set<Id<'field'>>; tables: Set<Id<'table'>> }

/**
 * What a computed field shows of other places. A lookup and a link are cut for each reader, so on their own they reveal nothing.
 * A formula, rollup or count is stored once for everyone: what it reads through them, it reads in full.
 */
export function sourcesOf(schema: BaseSchema, field: Field): Sources {
  const found: Sources = { fields: new Set(), tables: new Set() };
  const read = (id: Id<'field'>): void => readInFull(schema, id, found);
  const conditions = (filter: FilterGroup | null): void => { if (filter) fieldsInFilter(filter).forEach(read); };
  // From the text of the formula, because one that doesn't work at the moment has no plan.
  if (workedAs(field).type === 'formula') namedIn(field).forEach(read);
  // Kept once for everyone, too, so it changes when someone links a record that not all can see.
  if (field.type === 'modifiedTime' || field.type === 'modifiedBy') namedIn(field).filter((id) => schema.fields.get(id)?.type === 'link').forEach(read);
  if (field.type === 'lookup' || field.type === 'rollup' || field.type === 'count') {
    const link = schema.fields.get(field.options.linkFieldId);
    if (field.type !== 'lookup' && link?.type === 'link') found.tables.add(link.options.tableId);
    found.fields.add(field.options.linkFieldId);
    if (field.type === 'rollup') read(field.options.targetFieldId);
    if (field.type === 'lookup') found.fields.add(field.options.targetFieldId);
    conditions(field.options.filter);
  }
  return found;
}

/** Adds what someone sees who reads this field without the cuts that are made for each reader. */
export function readInFull(schema: BaseSchema, id: Id<'field'>, found: Sources): void {
  const field = schema.fields.get(id);
  if (!field || found.fields.has(id)) return;
  found.fields.add(id);
  if (field.type === 'link') {
    found.tables.add(field.options.tableId);
    const primary = schema.tables.get(field.options.tableId)?.primaryFieldId;
    if (primary) readInFull(schema, primary, found);
  }
  if (field.type === 'lookup') {
    const link = schema.fields.get(field.options.linkFieldId);
    if (link?.type === 'link') found.tables.add(link.options.tableId);
    readInFull(schema, field.options.targetFieldId, found);
  }
}

export const isReadable = (gate: Gate, schema: BaseSchema, id: Id<'field'>): boolean => {
  const field = schema.fields.get(id);
  const access = field && gate.table(field.tableId);
  return access !== undefined && access.permissions.has('record.read') && (access.fields.get(id) ?? 'hidden') !== 'hidden';
};
/** Whether nothing in the base is hidden from this person: no table, no field, no record. */
export const seesWholeBase = (gate: Gate, schema: BaseSchema): boolean => [...schema.tables.keys()].every((id) => seesAllRecords(gate, id)) && [...schema.fields.keys()].every((id) => isReadable(gate, schema, id));
/** null: not in the trash. For a field that is deleted for good nobody knows any more whether a rule hid it. */
const hiddenInTrash = (db: Database, id: Id<'field'>): boolean | null => {
  const row = prepared(db, "SELECT EXISTS (SELECT 1 FROM field_rules r WHERE r.field_id = f.id AND r.access = 'hidden') AS hidden FROM fields f WHERE f.id = ? AND f.deleted_at IS NOT NULL").get(id);
  return row ? row['hidden'] === 1 : null;
};
export const isOpenInTrash = (db: Database, id: Id<'field'>): boolean => hiddenInTrash(db, id) === false;
export const isRuledInTrash = (db: Database, id: Id<'field'>): boolean => hiddenInTrash(db, id) === true;
/** Fields that the saved options name. Also for a formula that doesn't work at the moment. */
export function namedIn(one: Field): Id<'field'>[] {
  const field = workedAs(one);
  switch (field.type) {
    case 'formula':
      try { return fieldPlaces(field.options.formula).flatMap(({ name }) => (isId('field', name) ? [name] : [])); } catch (error) {
        if (error instanceof FormulaSyntaxError) return [];
        throw error;
      }
    case 'lookup': case 'rollup': case 'count': {
      const { linkFieldId, filter } = field.options;
      return [linkFieldId, ...(field.type === 'count' ? [] : [field.options.targetFieldId]), ...(filter ? fieldsInFilter(filter) : [])];
    }
    case 'modifiedTime': case 'modifiedBy': return field.options.watchedFieldIds ?? [];
    // The other side of a link stays as it is stored, whatever the request says.
    default: return [];
  }
}
/**
 * The answer that this person got leaves out conditions and watched fields they can't see. Saving it back would remove them for everyone,
 * and without a condition the field shows more than its maker decided. Fields in the trash count as gone.
 */
export function needWholeDefinition(gate: Gate, schema: BaseSchema, field: Field): void {
  if (namedIn(field).some((id) => schema.fields.has(id) && !isReadable(gate, schema, id))) throw new AppError('notAllowed', 'This field uses a field you cannot see, so you cannot change it');
}

/** Nobody can build a field that shows them what they can't see. `fresh`: fields made in the same request. */
export function needSources(gate: Gate, schema: BaseSchema, { fields, tables }: Sources, fresh: ReadonlySet<Id<'field'>>): void {
  if ([...fields].some((id) => !fresh.has(id) && !isReadable(gate, schema, id))) throw new AppError('notAllowed', 'This field would draw on a field you cannot see');
  if (![...tables].every((id) => seesAllRecords(gate, id))) throw new AppError('notAllowed', 'This field would draw on records you cannot see');
}
export const seesAllRecords = (gate: Gate, id: Id<'table'>): boolean => { const { permissions, recordFilters } = gate.table(id); return permissions.has('record.read') && recordFilters === null; };
/** Whether nothing is cut for this person of what the field shows. Only then may they decide by it what others get, or learn what it says of a record. */
export function isReadableInFull(gate: Gate, schema: BaseSchema, id: Id<'field'>): boolean {
  const found: Sources = { fields: new Set(), tables: new Set() };
  readInFull(schema, id, found);
  return [...found.fields].every((one) => isReadable(gate, schema, one)) && [...found.tables].every((one) => seesAllRecords(gate, one));
}
/** The creator is told when others see less of the sources than this field shows. */
export function warningsFor(db: Database, sources: Sources): string[] {
  const { fields, tables } = limitsOn(db, sources);
  return [
    ...(fields ? [t('Some people cannot see a field this one draws on. They may learn its content here.')] : []),
    ...(tables ? [t('Some people cannot see all records this field draws on. It counts them for everyone.')] : []),
  ];
}
/** Whether a rule or a role hides something of it from anyone. */
export function limitsOn(db: Database, { fields, tables }: Sources): { fields: boolean; tables: boolean } {
  const limited = (id: Id<'table'>) => prepared(db, `SELECT 1 FROM record_rules WHERE table_id = ?1
    UNION ALL SELECT 1 FROM role_grants WHERE scope_level = 'table' AND scope_id = ?1 LIMIT 1`).get(id);
  return { fields: [...fields].some((id) => prepared(db, "SELECT 1 FROM field_rules WHERE field_id = ? AND access = 'hidden' LIMIT 1").get(id)), tables: [...tables].some(limited) };
}

/**
 * What a field reads by its saved definition. The plan for calculating isn't enough here: a formula that can't be calculated at the moment, because
 * a field is in the trash or it stands on a circle, needs nothing there. It works again as soon as that is over, and nobody checks it then.
 */
export function readsOf(schema: BaseSchema, field: Field): Need[] {
  if (field.type === 'modifiedTime' || field.type === 'modifiedBy') return namedIn(field).filter((id) => schema.fields.get(id)?.type === 'link').map((fieldId) => ({ fieldId, through: null }));
  return needsOf(field, new Set(namedIn(field)), (tableId) => schema.tables.get(tableId)?.primaryFieldId ?? null);
}

/** Record rules that read one of these fields, directly or through formulas, lookups and links, also those that can't be calculated at the moment. */
export function rulesReading(db: Database, schema: BaseSchema, changed: Iterable<Id<'field'>>): { id: Id<'rule'>; tableId: Id<'table'> }[] {
  const wanted = new Set(changed);
  const { needs } = planOf(schema).graph;
  const found: { id: Id<'rule'>; tableId: Id<'table'> }[] = [];
  for (const row of prepared(db, 'SELECT r.id, r.table_id, r.records FROM record_rules r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ?').all(schema.id)) {
    const filter = ruleFilterSchema.safeParse(JSON.parse(String(row['records'])));
    if (!filter.success) continue;
    const next = [...fieldsInFilter(filter.data)];
    const seen = new Set(next);
    for (let id = next.pop(); id; id = next.pop()) {
      if (wanted.has(id)) { found.push({ id: row['id'] as Id<'rule'>, tableId: row['table_id'] as Id<'table'> }); break; }
      const field = schema.fields.get(id);
      for (const need of [...needs.get(id) ?? [], ...(field ? readsOf(schema, field) : [])]) if (!seen.has(need.fieldId)) { seen.add(need.fieldId); next.push(need.fieldId); }
    }
  }
  return found;
}
/** For another type or fewer options: an emptied cell is not "internal" any more, and nobody but the person who does this knows whether that is right. */
export function guardsWarning(db: Database, fieldId: Id<'field'>): string[] {
  const inRule = prepared(db, "SELECT 1 FROM record_rules r, json_tree(r.records) c WHERE c.key = 'fieldId' AND c.value = ? LIMIT 1").get(fieldId);
  const inPage = prepared(db, `SELECT 1 FROM pages p, json_tree(coalesce(p.published, p.draft)) c WHERE p.deleted_at IS NULL AND c.type = 'object'
    AND json_extract(c.value, '$.fieldId') = ? AND json_extract(c.value, '$.operator') IS NOT NULL LIMIT 1`).get(fieldId);
  if (!inRule && !inPage) return [];
  return [inRule && inPage ? t('Access rules and pages filter by this field. A condition whose value is gone matches nothing. Check afterwards who sees what.')
    : inRule ? t('An access rule filters by this field. A condition whose value is gone matches nothing. Check afterwards who sees what.')
      : t('A page filters by this field. A condition whose value is gone matches nothing. Check afterwards who sees what.')];
}
/** Otherwise someone who builds tables could open records by changing what a rule reads. `except`: a table that goes or comes back with its rules. */
export function needRuleRights(db: Database, gate: Gate, schema: BaseSchema, changed: Iterable<Id<'field'>>, except?: Id<'table'>): void {
  for (const { tableId } of rulesReading(db, schema, changed)) {
    if (tableId !== except && !gate.table(tableId).permissions.has('access.manage')) throw new AppError('notAllowed', 'An access rule reads this field, so only someone who manages access can change it');
  }
}
