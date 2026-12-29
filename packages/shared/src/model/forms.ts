import { z } from 'zod';
import { idSchema } from './ids.ts';
import type { Id } from './ids.ts';
import { fieldsInFilter, storedFilterSchema, strictFilterSchema } from './filters.ts';
import { lookSchema } from './looks.ts';
import { phrase } from '../language/speech.ts';

/** One question of a form. */
const formFieldSchema = z.strictObject({
  fieldId: idSchema('field'), required: z.boolean(), label: z.string().max(255).optional(), help: z.string().max(2000).default(''),
  /** Asked only while this is true of the answers so far. A condition can only use fields that come earlier in the form. */ showIf: strictFilterSchema.nullable(),
  /** As the API takes values. */ defaultValue: z.unknown().optional(),
  /** false: never asked, `defaultValue` is always written. Nobody who fills in the form learns of it. */ asked: z.boolean().default(true),
  /** By link, a form offers linked records only when the builder chose which. A group without conditions: all of them. */ linkChoices: storedFilterSchema.nullable(),
  /** A field of the linked table, shown beside the name so that two records with the same name can be told apart. */ linkShows: idSchema('field').optional(),
}).refine((field) => field.asked || (field.defaultValue !== undefined && !field.showIf), phrase('A field that is not asked needs a value, and no condition'));

/** What a form is, as a view of a table and as a page of an interface. */
export const formShape = {
  title: z.string().max(255), intro: z.string().max(5000), thanks: z.string().max(5000), sendLabel: z.string().max(60).default(''),
  /** After sending: an empty form for the next answer can be opened. */ again: z.boolean().default(true),
  /** The address may bring answers: `?<field ID or name>=text`. They can be changed before sending. */ mayPrefill: z.boolean().default(false),
  /** Left out while nobody has chosen one. */ look: lookSchema.optional(),
  fields: z.array(formFieldSchema).max(500),
};
const formSchema = z.strictObject(formShape);
export type FormField = z.infer<typeof formFieldSchema>;
export type FormConfig = z.infer<typeof formSchema>;

/** `linked` fields belong to the table a link field points to, so they are checked there. */
export function fieldsInForm(fields: readonly FormField[]): { own: Set<Id<'field'>>; linked: Map<Id<'field'>, Set<Id<'field'>>> } {
  const own = new Set<Id<'field'>>();
  const linked = new Map<Id<'field'>, Set<Id<'field'>>>();
  for (const field of fields) {
    own.add(field.fieldId);
    if (field.showIf) fieldsInFilter(field.showIf).forEach((id) => own.add(id));
    const theirs = [...(field.linkChoices ? fieldsInFilter(field.linkChoices) : []), ...(field.linkShows ? [field.linkShows] : [])];
    if (theirs.length > 0) linked.set(field.fieldId, new Set(theirs));
  }
  return { own, linked };
}
/** What is wrong with the form as a whole. null: nothing. */
export function formProblem(fields: readonly FormField[]): string | null {
  const before = new Set<Id<'field'>>();
  for (const field of fields) {
    if (before.has(field.fieldId)) return phrase('A field is in the form twice');
    if (field.showIf && [...fieldsInFilter(field.showIf)].some((id) => !before.has(id))) return phrase('A condition can only use fields that come earlier in the form');
    before.add(field.fieldId);
  }
  return null;
}
