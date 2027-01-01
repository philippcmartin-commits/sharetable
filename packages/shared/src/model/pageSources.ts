import { z } from 'zod';
import { areFewShowing, fieldsInFilter, filterGroupSchema, ruleFilterSchema, strictFilterSchema } from './filters.ts';
import { IN_A_ROW } from './fieldRows.ts';
import { idSchema } from './ids.ts';
import { fieldsInShowing, sortSchema, TOO_MANY_SHOWING } from './views.ts';
import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

const fieldId = idSchema('field');
/**
 * What a page shows and allows. People with interface access only can reach exactly this and nothing else.
 * `fields` is the complete list: filter, sort, colours, grouping, measures and user filters may only use fields named here.
 */
export const pageSourceSchema = z.strictObject({
  tableId: idSchema('table'), filter: filterGroupSchema.nullable(), sort: sortSchema,
  fields: z.array(z.strictObject({
    fieldId, editable: z.boolean(),
    /** false: used for grouping or measuring, value never sent on its own. */ shown: z.boolean().default(true),
    /** Link fields: which records may be offered. null: none. Names of linked records are always shown, see decision 002. */
    linkChoices: ruleFilterSchema.nullable().default(null),
    /** In the window of a record the field is only there while this is true. Strangers don't get the value otherwise; for everybody else it is a matter of looks (decision 036). */
    showIf: strictFilterSchema.optional(),
  }).refine((field) => field.shown || !field.editable, phrase('A field that is not shown cannot be editable'))).max(500).refine(areFewShowing, TOO_MANY_SHOWING),
  /**
   * Which fields stand beside each other where a record is open. Shown fields that aren't named follow, each in a row of its own, so without it they all stand below each other.
   * It is about looks and gives no rights: whoever cuts `fields` for somebody cuts this with `rowsOf`.
   */
  rows: z.array(z.array(fieldId).min(1).max(IN_A_ROW)).max(500).optional(),
  allowCreate: z.boolean(), allowDelete: z.boolean(), allowComments: z.boolean(),
  /** Page that opens for a record. Must be in the same interface. */ detailPageId: idSchema('page').nullable(),
});
export type PageSource = z.infer<typeof pageSourceSchema>;

/** Where no record opens, a condition for showing a field would decide nothing. */
export const decidesNothing = ({ fields }: PageSource): Said[] =>
  (fields.some(({ showIf }) => showIf) ? [phrase('Only where a page shows records can a condition decide whether a field is shown')] : []);
/** `shown`: what people see on the page. Everything named has to be in the list, and that only once. */
export function sourceProblems(source: PageSource, ids: readonly (string | null)[], shown: readonly (string | null)[] = []): Said[] {
  const listed = new Map(source.fields.map((field) => [field.fieldId as string, field.shown]));
  const placed = source.rows?.flat() ?? [];
  const used = [...ids, ...shown, ...placed, ...source.sort.map((sort) => sort.fieldId), ...(source.filter ? fieldsInFilter(source.filter) : []), ...fieldsInShowing(source.fields)];
  return [
    ...(listed.size < source.fields.length ? [phrase('A field is in the list twice')] : []),
    ...(new Set(placed).size < placed.length ? [phrase('A field stands in the rows twice')] : []),
    ...[...new Set(used)].filter((id) => id && !listed.has(id)).map((id) => phrase('{id} is used but not in the list of fields', { id: String(id) })),
    ...[...new Set(shown)].filter((id) => id && listed.get(id) === false).map((id) => phrase('{id} is seen on the page, so it has to be a field that is shown', { id: String(id) })),
  ];
}
