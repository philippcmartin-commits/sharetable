import { z } from 'zod';
import { idSchema } from './ids.ts';
import type { FilterGroup } from './filters.ts';
import type { Id } from './ids.ts';
import { revisionSchema } from './revision.ts';
import { nameSchema } from './names.ts';
import { MAX_CONDITIONS, areFewConditions } from './filterGroups.ts';
import { SUMMARIES } from './summaries.ts';
import { areFewShowing, fieldsInFilter, filterGroupSchema, strictFilterSchema } from './filters.ts';
import { fieldsInForm, formShape } from './forms.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';

const fieldId = idSchema('field');
export const sortSchema = z.array(z.strictObject({ fieldId, direction: z.enum(['asc', 'desc']) })).max(10);
export const colorRuleSchema = z.discriminatedUnion('by', [
  z.strictObject({ by: z.literal('option'), fieldId }),
  z.strictObject({ by: z.literal('conditions'), rules: z.array(z.strictObject({ filter: filterGroupSchema, color: z.string().max(30) })).max(30)
    .refine((rules) => areFewConditions(rules.map(({ filter }) => filter)), refusal(phrase('At most {count} conditions for all colours together', { count: MAX_CONDITIONS }))) }),
]);

export const TOO_MANY_SHOWING = refusal(phrase('At most {count} conditions for showing fields together', { count: MAX_CONDITIONS }));
const common = {
  filter: filterGroupSchema.nullable(),
  sort: sortSchema,
  /** Order and visibility of columns. A field that is missing here is new and shown at the end. */
  fields: z.array(z.strictObject({ fieldId, hidden: z.boolean(), width: z.int().min(40).max(2000).optional(), summary: z.enum(SUMMARIES).optional(),
    /** In the window of a record the field is only there while this is true. A matter of looks and no protection (decision 036). */ showIf: strictFilterSchema.optional(),
  })).max(1000).refine(areFewShowing, TOO_MANY_SHOWING),
  color: colorRuleSchema.nullable(),
  /** Lets people use the view although it reads a field they can't see. Only someone who can read all of them may switch it on. */
  mayReveal: z.boolean().default(false),
};
const group = z.array(z.strictObject({ fieldId, direction: z.enum(['asc', 'desc']) })).max(3);

export const viewConfigSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('grid'), ...common, group, rowHeight: z.enum(['short', 'medium', 'tall', 'extraTall']) }),
  z.strictObject({ type: z.literal('kanban'), ...common, stackFieldId: fieldId, coverFieldId: fieldId.nullable() }),
  z.strictObject({ type: z.literal('calendar'), ...common, startFieldId: fieldId, endFieldId: fieldId.nullable() }),
  z.strictObject({ type: z.literal('gallery'), ...common, coverFieldId: fieldId.nullable() }),
  z.strictObject({ type: z.literal('timeline'), ...common, group, startFieldId: fieldId, endFieldId: fieldId }),
  z.strictObject({ type: z.literal('form'), ...formShape }),
]);
export type ViewConfig = z.infer<typeof viewConfigSchema>;
export const viewInputSchema = z.strictObject({
  name: nameSchema(255), config: viewConfigSchema,
  personal: z.boolean().default(false), locked: z.boolean().default(false),
});
/** What a change leaves out stays as it is. */
export const viewChangesSchema = z.strictObject({
  name: nameSchema(255).optional(), config: viewConfigSchema.optional(), personal: z.boolean().optional(), locked: z.boolean().optional(),
  ifRevision: revisionSchema.optional(),
});

export function fieldsInColor(color: z.infer<typeof colorRuleSchema> | null): Id<'field'>[] {
  if (color === null) return [];
  return color.by === 'option' ? [color.fieldId] : color.rules.flatMap((rule) => [...fieldsInFilter(rule.filter)]);
}
/** Fields that decide whether others are shown in the window of a record. The records of the view are the same without them. */
export const fieldsInShowing = (fields: readonly { showIf?: FilterGroup | undefined }[]): Id<'field'>[] => fields.flatMap(({ showIf }) => (showIf ? [...fieldsInFilter(showIf)] : []));
/** Every field of this table whose value influences what the view shows. Grid columns are not included; they are cut per person. */
export function fieldsInView(config: ViewConfig): Set<Id<'field'>> {
  const used = new Set<Id<'field'>>();
  const add = (id: Id<'field'> | null) => { if (id) used.add(id); };
  if (config.type === 'form') { fieldsInForm(config.fields).own.forEach(add); return used; }
  if (config.filter) fieldsInFilter(config.filter).forEach(add);
  config.sort.forEach((sort) => add(sort.fieldId));
  fieldsInColor(config.color).forEach(add);
  if ('group' in config) config.group.forEach((level) => add(level.fieldId));
  if (config.type === 'kanban') add(config.stackFieldId);
  if (config.type === 'kanban' || config.type === 'gallery') add(config.coverFieldId);
  if (config.type === 'calendar' || config.type === 'timeline') { add(config.startFieldId); add(config.endFieldId); }
  return used;
}
