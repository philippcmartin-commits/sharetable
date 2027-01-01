import { z } from 'zod';
import { timeZoneSchema } from './dates.ts';
import { fieldDefaultSchema } from './fieldDefaults.ts';
import { fieldsInFilter, strictFilterSchema } from './filters.ts';
import { idSchema } from './ids.ts';
import type { Id } from './ids.ts';
import { phrase } from '../language/speech.ts';

/** Asked before a button does what it does. An empty text stands for a sentence that fits what it does. */
const asksSchema = z.strictObject({ title: z.string().max(120), text: z.string().max(1000), yes: z.string().max(60) });
const ACTS = ['automationId', 'address', 'pageId', 'set', 'removes', 'copiesLink'] as const;

/** Does one thing with the record that is open or the row it stands in. */
export const pageButtonSchema = z.strictObject({
  id: z.string().min(1).max(40), label: z.string().min(1).max(60), /** Missing: green. */ color: z.string().max(30).optional(),
  /** Its trigger is a button. */ automationId: idSchema('automation').optional(),
  /** Worked out for each record, like a button field. Its fields are in the list of the page. */ address: z.strictObject({ formula: z.string().max(20_000), timeZone: timeZoneSchema }).optional(),
  /** Of the same interface. */ pageId: idSchema('page').optional(),
  /** Writes exactly this into the record, also into fields that readers of the page can't change otherwise. `now` and `maker` are the moment of the click and whoever clicks. `to` null: empties it. */
  set: z.array(z.strictObject({ fieldId: idSchema('field'), to: fieldDefaultSchema.nullable() })).max(20).optional(),
  /** Moves the record to the trash. */ removes: z.literal(true).optional(),
  /** Of the record on this page. */ copiesLink: z.literal(true).optional(),
  asks: asksSchema.optional(),
  /** It is only there for records that fit. The server refuses to act for any other. */ showIf: strictFilterSchema.optional(),
}).refine((button) => ACTS.filter((one) => button[one] !== undefined).length === 1, phrase('A button does one thing: it starts an automation, opens an address or a page, changes the record, deletes it or copies its link'))
  .refine(({ set = [] }) => new Set(set.map(({ fieldId }) => fieldId)).size === set.length, phrase('A button sets a field only once'));
export type PageButton = z.infer<typeof pageButtonSchema>;

/** They have to be in the list of the page. */
export const fieldsInButtons = (buttons: readonly PageButton[]): Id<'field'>[] => buttons.flatMap(({ set = [], showIf }) => [...set.map(({ fieldId }) => fieldId), ...(showIf ? fieldsInFilter(showIf) : [])]);
