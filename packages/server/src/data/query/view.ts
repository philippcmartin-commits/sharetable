import { AppError, fieldsInView, viewConfigSchema } from '@sharetable/shared';
import type { Field, FilterGroup, Id, TableAccess, ViewConfig } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { TableSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';

export interface ViewPart {
  filter: FilterGroup | null;
  /** Groups first, so that the records of a group stand together. `groups`: how many of them there are. */ groups: number; sort: { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[];
  /** Conditions that give colours, in their order. */ colors: FilterGroup[];
  /** Shown columns in their order. May contain fields the person can't read. */ columns: Field[];
}
const unknownView = (): AppError => new AppError('notFound', 'This view does not exist', { path: ['viewId'] });

/**
 * What a stored view asks for. If a condition, sort, group or colour reads a field this person can't see, the view is refused:
 * leaving the condition out would show other records than the view promises, using it would reveal the value.
 * "May reveal" lifts this for shared views only. Whoever switched it on could read the field and decided it for everyone;
 * in a personal view it could only be left over from a time when its owner still had the right.
 */
export function readView(stage: Reading, gate: Gate, table: TableSchema, access: TableAccess, viewId: Id<'view'>): ViewPart {
  const row = prepared(stage.db, 'SELECT config, owner_id FROM views WHERE id = ? AND table_id = ? AND deleted_at IS NULL').get(viewId, table.id);
  // Views belong to the base. A page has its own filter and fields, and "may reveal" was not decided for its readers.
  if (!row || access.doorFields || (row['owner_id'] !== null && row['owner_id'] !== gate.userId)) throw unknownView();
  const parsed = viewConfigSchema.safeParse(JSON.parse(String(row['config'])));
  if (!parsed.success) throw unknownView();
  const config = parsed.data;
  if (config.type === 'form') throw new AppError('invalidRequest', 'A form shows no records', { path: ['viewId'] });
  const mayReveal = config.mayReveal && row['owner_id'] === null;
  // A deleted field is not hidden from this person. Its condition matches nothing, for everyone.
  const hidden = [...fieldsInView(config)].some((id) => stage.schema.fields.has(id) && (access.fields.get(id) ?? 'hidden') === 'hidden');
  if (hidden && !mayReveal) throw new AppError('notAllowed', 'This view needs a field you cannot see', { path: ['viewId'] });
  const group = 'group' in config ? config.group : config.type === 'kanban' ? [{ fieldId: config.stackFieldId, direction: 'asc' as const }] : [];
  return { filter: config.filter, groups: group.length, sort: [...group, ...config.sort], colors: config.color?.by === 'conditions' ? config.color.rules.map(({ filter }) => filter) : [], columns: columnsOf(config, table) };
}
function columnsOf(config: Exclude<ViewConfig, { type: 'form' }>, table: TableSchema): Field[] {
  const byId = new Map(table.fields.map((field) => [field.id, field]));
  const listed = new Set(config.fields.map((column) => column.fieldId));
  // New fields are missing in the view and come last.
  return [...config.fields.flatMap(({ fieldId, hidden }) => (hidden ? [] : byId.get(fieldId) ?? [])), ...table.fields.filter((field) => !listed.has(field.id))];
}
