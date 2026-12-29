import { z } from 'zod';
import { extensionKeySchema } from '../extensions/manifest.ts';
import { idSchema } from './ids.ts';
import type { Id } from './ids.ts';
import { decidesNothing, pageSourceSchema, sourceProblems } from './pageSources.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

/** `newest`: each version as soon as it is published. That hands the authors as much trust as whoever publishes the page has. */
const extensionVersionSchema = z.union([z.int().min(1), z.literal('newest')]);

/** One table that the extension asks for, by its key, and which fields stand for the fields it asks for. */
const extensionSourceSchema = z.strictObject({
  key: extensionKeySchema, source: pageSourceSchema, fields: z.record(extensionKeySchema, z.array(idSchema('field')).min(1).max(100)),
});
/**
 * How an extension is connected, the same on a page and in a base. On a page the place in `sources` is `Door.item`, and the server holds everybody to exactly what stands here.
 * In a base the person has their own rights already, and the app hands the extension no more than this.
 */
export const extensionShape = {
  /** null: none is chosen yet, for example after the base was restored in another workspace. */ extensionId: idSchema('extension').nullable(), version: extensionVersionSchema,
  sources: z.array(extensionSourceSchema).max(20), settings: z.record(extensionKeySchema, z.union([z.string().max(5000), z.number(), z.boolean()])),
};
const useSchema = z.strictObject(extensionShape);
export type ExtensionUse = z.infer<typeof useSchema>;
/** In a base. */
export const extensionUseSchema = useSchema.superRefine((use, ctx) => {
  for (const problem of extensionUseProblems(use)) ctx.addIssue({ code: 'custom', ...refusal(problem) });
  if (use.sources.some(({ source }) => source.detailPageId !== null)) ctx.addIssue({ code: 'custom', message: 'Only an extension on a page can open a page' });
});

/** What is wrong whatever the extension is. A field without a key would be handed out for nothing. */
export function extensionUseProblems({ sources }: Pick<ExtensionUse, 'sources'>): Said[] {
  const twice = new Set(sources.map((one) => one.key)).size < sources.length ? [phrase('A table of the extension is chosen twice')] : [];
  return [...twice, ...sources.flatMap(({ source, fields }) => {
    const named = new Set<string>(Object.values(fields).flat());
    return [
      ...sourceProblems(source, [], [...named]), ...decidesNothing(source),
      ...source.fields.filter((field) => field.shown && !named.has(field.fieldId)).map((field) => phrase('{fieldId} is shown, but the extension has no use for it', { fieldId: field.fieldId })),
    ];
  })];
}
/** Fields that stand for one that the extension asks for. */
export const chosenFields = (source: Pick<ExtensionUse['sources'][number], 'fields'>, key: string): readonly Id<'field'>[] => (Object.hasOwn(source.fields, key) ? source.fields[key] ?? [] : []);
