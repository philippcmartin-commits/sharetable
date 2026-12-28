import { z } from 'zod';
import { FIELD_TYPES } from '../model/fields.ts';
import { nameSchema } from '../model/names.ts';
import { phrase } from '../language/speech.ts';

/** Keys are used as names of properties, so none may be one that every object has. */
export const extensionKeySchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,39}$/, phrase('A key begins with a small letter and has up to 40 letters and digits')).refine((name) => !(name in {}), phrase('This key is reserved'));
const said = { key: extensionKeySchema, label: nameSchema(120), help: z.string().max(500).default('') };
const differ = (list: readonly { key: string }[]): boolean => new Set(list.map((one) => one.key)).size === list.length;
const SAME = phrase('Two have the same key');

const fieldNeedSchema = z.strictObject({
  ...said,
  /** What fits. Left out: any type. */ types: z.array(z.enum(FIELD_TYPES)).min(1).max(FIELD_TYPES.length).default([...FIELD_TYPES]),
  /** Several fields can be chosen. */ many: z.boolean().default(false),
  /** The extension works without it. */ optional: z.boolean().default(false),
});
const tableNeedSchema = z.strictObject({
  ...said, fields: z.array(fieldNeedSchema).max(60).refine(differ, SAME).default([]),
  /** The most it asks for. Whoever adds the extension can allow less. */ may: z.array(z.enum(['create', 'update', 'delete'])).max(3).default([]),
});
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i, phrase('A colour looks like #1a7f5a'));
const settingSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), ...said, default: z.string().max(2000).default('') }),
  z.strictObject({ type: z.literal('number'), ...said, default: z.number().default(0), min: z.number().optional(), max: z.number().optional() })
    .refine(({ default: value, min, max }) => value >= (min ?? -Infinity) && value <= (max ?? Infinity), phrase('The default has to be between min and max. Without one it is 0')),
  z.strictObject({ type: z.literal('checkbox'), ...said, default: z.boolean().default(false) }),
  z.strictObject({ type: z.literal('choice'), ...said, choices: z.array(z.strictObject({ value: z.string().min(1).max(100), label: nameSchema(120) })).min(1).max(100), /** Left out: the first. */ default: z.string().max(100).optional() })
    .refine(({ default: value, choices }) => value === undefined || choices.some((choice) => choice.value === value), phrase('The default is not one of the choices')),
  z.strictObject({ type: z.literal('color'), ...said, default: colorSchema.default('#17614a') }),
]);

export const extensionManifestSchema = z.strictObject({
  name: nameSchema(120),
  description: z.string().max(2000).default(''),
  needs: z.strictObject({
    tables: z.array(tableNeedSchema).max(20).refine(differ, SAME).default([]),
    settings: z.array(settingSchema).max(60).refine(differ, SAME).default([]),
  }).default({ tables: [], settings: [] }),
});
export type ExtensionManifest = z.infer<typeof extensionManifestSchema>;
export type ExtensionSetting = z.infer<typeof settingSchema>;
