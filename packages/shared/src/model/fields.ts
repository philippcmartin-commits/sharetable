import { z } from 'zod';
import { idSchema } from './ids.ts';
import { nameSchema } from './names.ts';
import { timeZoneSchema } from './dates.ts';
import { storedFilterSchema } from './filters.ts';
import { RESULT_TYPES } from './operators.ts';
import { fieldDefaultSchema } from './fieldDefaults.ts';
import { refusal, saidIn } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';

const none = z.strictObject({});
/** `notify`: whoever is put in by somebody else is told (decision 013). */
const people = z.strictObject({ notify: z.boolean().default(true) });
const precision = z.int().min(0).max(8);
const optionSchema = z.strictObject({ id: idSchema('option'), name: z.string().min(1).max(200), color: z.string().max(30) });
export type SelectOption = z.infer<typeof optionSchema>;
const selectOptions = z.strictObject({ options: z.array(optionSchema).max(2000) });
const dateFormat = z.enum(['iso', 'local', 'friendly', 'us', 'european']);
/** Worked out by the server from the formula, never taken from the request. */
const result = z.enum(RESULT_TYPES);

/** Also decides on which day a moment is, where only the day is shown. Null or missing, as in every field made before version 0.6.0: the zone of the base. */
const ownZone = timeZoneSchema.nullable().optional();
const currency = z.strictObject({ precision, symbol: z.string().min(1).max(5) });
const duration = z.strictObject({ format: z.enum(['h:mm', 'h:mm:ss', 'h:mm:ss.S']) });
/** How the result of a formula or rollup is shown: like a field of that type. It changes nothing about the value, and does nothing while the result is of another type. */
const resultFormatSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('number'), options: z.strictObject({ precision }) }),
  z.strictObject({ type: z.literal('currency'), options: currency }),
  z.strictObject({ type: z.literal('percent'), options: z.strictObject({ precision }) }),
  z.strictObject({ type: z.literal('duration'), options: duration }),
  z.strictObject({ type: z.literal('date'), options: z.strictObject({ format: dateFormat }) }),
  z.strictObject({ type: z.literal('dateTime'), options: z.strictObject({ format: dateFormat, hour12: z.boolean() }) }),
]);
export type ResultFormat = z.infer<typeof resultFormatSchema>;
const format = resultFormatSchema.optional();

/** `address`: a formula that gives each record an address of its own to open. A button does one of the two, or nothing yet. */
const button = <T extends z.ZodType>(timeZone: T) => z.strictObject({
  label: z.string().min(1).max(60), color: z.string().max(30), automationId: idSchema('automation').nullable(),
  address: z.strictObject({ formula: z.string().max(20_000), timeZone }).optional(),
}).refine(({ automationId, address }) => automationId === null || !address, phrase('A button either starts an automation or opens an address'));

/** Stored settings per field type. The key is the stored type name. Requests use `fieldInputSchema`. */
export const FIELD_OPTIONS = {
  text: none,
  longText: z.strictObject({ rich: z.boolean().default(false) }),
  number: z.strictObject({ precision, allowNegative: z.boolean().default(true) }),
  currency,
  percent: z.strictObject({ precision }),
  duration,
  rating: z.strictObject({ max: z.int().min(1).max(10) }),
  checkbox: none,
  singleSelect: selectOptions,
  multiSelect: selectOptions,
  date: z.strictObject({ format: dateFormat }),
  dateTime: z.strictObject({ format: dateFormat, hour12: z.boolean(), timeZone: timeZoneSchema.nullable() }),
  singleUser: people,
  multiUser: people,
  attachment: none,
  url: none,
  email: none,
  phone: none,
  /**
   * Two fields, one stored row per link. The field with side "from" owns the rows (links.link_field_id is its ID);
   * the reverse field has side "to" and only reads and writes the owner's rows. Also for links within one table.
   */
  link: z.strictObject({
    tableId: idSchema('table'), reverseFieldId: idSchema('field').nullable(), side: z.enum(['from', 'to']), single: z.boolean().default(false),
  }).refine((link) => link.side === 'from' || link.reverseFieldId !== null, phrase('Side "to" needs the field that owns the links')),
  lookup: z.strictObject({ linkFieldId: idSchema('field'), targetFieldId: idSchema('field'), filter: storedFilterSchema.nullable() }),
  rollup: z.strictObject({
    linkFieldId: idSchema('field'), targetFieldId: idSchema('field'), filter: storedFilterSchema.nullable(),
    formula: z.string().max(20_000), result, timeZone: timeZoneSchema, format,
  }),
  count: z.strictObject({ linkFieldId: idSchema('field'), filter: storedFilterSchema.nullable() }),
  formula: z.strictObject({ formula: z.string().max(20_000), result, timeZone: timeZoneSchema, format }),
  autonumber: none,
  button: button(timeZoneSchema),
  createdTime: z.strictObject({ withTime: z.boolean(), timeZone: ownZone }),
  modifiedTime: z.strictObject({ withTime: z.boolean(), watchedFieldIds: z.array(idSchema('field')).nullable(), timeZone: ownZone }),
  createdBy: none,
  modifiedBy: z.strictObject({ watchedFieldIds: z.array(idSchema('field')).nullable() }),
} as const;

export type FieldType = keyof typeof FIELD_OPTIONS;
export const FIELD_TYPES = Object.keys(FIELD_OPTIONS) as [FieldType, ...FieldType[]];

export type Field = {
  [T in FieldType]: {
    id: `fld${string}`; tableId: `tbl${string}`; name: string; description: string; type: T;
    options: z.infer<(typeof FIELD_OPTIONS)[T]>;
  };
}[FieldType];

/** Where the request differs from what is stored, because the server works the rest out. */
const linkFilter = { linkFieldId: idSchema('field'), filter: storedFilterSchema.nullable().default(null) };
const INPUT_OPTIONS: Partial<Record<FieldType, z.ZodType>> = {
  link: z.strictObject({ tableId: idSchema('table'), single: z.boolean().default(false), withReverse: z.boolean().default(true) }),
  lookup: z.strictObject({ ...linkFilter, targetFieldId: idSchema('field') }),
  count: z.strictObject(linkFilter),
  /** Without a time zone the base's zone applies. Without a format the field keeps the one it has; null takes it away. */
  formula: z.strictObject({ formula: z.string().max(20_000), timeZone: timeZoneSchema.optional(), format: format.nullable() }),
  rollup: z.strictObject({ ...linkFilter, targetFieldId: idSchema('field'), formula: z.string().max(20_000), timeZone: timeZoneSchema.optional(), format: format.nullable() }),
  button: button(timeZoneSchema.optional()),
};

export const fieldInputSchema = z.strictObject({
  name: nameSchema(255),
  description: z.string().max(5000).default(''),
  type: z.enum(FIELD_TYPES),
  options: z.unknown(),
  default: fieldDefaultSchema.nullable().default(null),
}).transform((input, ctx) => ({ ...input, options: optionsFor(input.type, input.options, ctx) }));
export type FieldInput = z.infer<typeof fieldInputSchema>;
function optionsFor(type: FieldType, options: unknown, ctx: z.RefinementCtx): unknown {
  const parsed = (INPUT_OPTIONS[type] ?? FIELD_OPTIONS[type]).safeParse(options ?? {});
  if (parsed.success) return parsed.data;
  for (const issue of parsed.error.issues) ctx.addIssue({ code: 'custom', ...refusal(saidIn(issue)), path: ['options', ...issue.path] });
  return z.NEVER;
}

/** What a change leaves out stays as it is. Type and options belong together: `content` has both or isn't there. */
export const fieldChangesSchema = z.strictObject({
  name: nameSchema(255).optional(),
  description: z.string().max(5000).optional(),
  type: z.enum(FIELD_TYPES).optional(),
  options: z.unknown().optional(),
  /** null: none from now on. */ default: fieldDefaultSchema.nullable().optional(),
}).transform(({ name, description, type, options, default: wanted }, ctx) => {
  if (type === undefined && options !== undefined) { ctx.addIssue({ code: 'custom', message: 'Options need the type with them', path: ['type'] }); return z.NEVER; }
  return { name, description, default: wanted, content: type === undefined ? undefined : { type, options: optionsFor(type, options, ctx) } };
});
