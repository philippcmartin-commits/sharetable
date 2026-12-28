import { z } from 'zod';
import { spoken } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

const LONGEST_WHY = 2000;
/** A text of the app with its values, as `phrase` keeps it. */
const saidSchema = z.lazy((): z.ZodType => z.union([
  z.string().max(20_000),
  z.strictObject({ text: z.string().max(LONGEST_WHY), values: z.record(z.string().max(100), z.union([z.number(), saidSchema])), one: z.string().max(LONGEST_WHY).optional() }),
])) as z.ZodType<Said>;

/** Something that didn't come along, or only in another form. It is shown to the person, never left out in silence. */
export const leftOutSchema = z.strictObject({
  /** Where it was, for people: "Projects / Status". */ where: z.string().max(1000),
  what: z.enum(['field', 'formula', 'view', 'record', 'value', 'link', 'file', 'person', 'automation', 'step', 'interface', 'page', 'form', 'other']),
  /** `changed`: it is there in another form. `missing`: it isn't. */ how: z.enum(['changed', 'missing']),
  why: z.string().max(LONGEST_WHY),
  /** How it was in the other program, so a person or an AI can build it again. */ original: z.string().max(200_000).optional(),
  /** How often. The same in many cells is one entry, with the first one as the example. */ count: z.int().min(1).default(1),
  /** `where` and `why` with their values apart, for whoever reads the report in another language. Only ShareTable writes it, and never into a file that somebody takes away. */
  said: z.strictObject({ where: saidSchema.optional(), why: saidSchema.optional() }).optional(),
});
export type LeftOut = z.infer<typeof leftOutSchema>;

/** In the language of whoever reads it. A reason without values is its own key. */
export const toldLeft = <One extends Pick<LeftOut, 'where' | 'why' | 'said'>>({ said, ...one }: One): Omit<One, 'said'> =>
  ({ ...one, where: said?.where === undefined ? one.where : spoken(said.where), why: spoken(said?.why ?? one.why) });
