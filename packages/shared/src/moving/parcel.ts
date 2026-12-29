import { z } from 'zod';
import { FIELD_TYPES } from '../model/fields.ts';
import type { FieldType } from '../model/fields.ts';
import { isWorkedOut } from '../model/buttons.ts';
import { BASE_LIMITS, TOO_MANY_FIELDS } from '../model/limits.ts';
import { idSchema } from '../model/ids.ts';
import { interfacePictureSchema } from '../model/interfacePictures.ts';
import { baseLookSchema, interfaceLookSchema, interfaceNavigationSchema } from '../model/looks.ts';
import { nameSchema } from '../model/names.ts';
import { timeZoneSchema } from '../model/dates.ts';
import { leftOutSchema } from './leftOut.ts';

/**
 * One base outside of Toastable: a folder with `parcel.json` (this file), `records/<table ID>.jsonl` with one `parcelRecordSchema` per line,
 * and `files/<name>`. Readers of other programs write it, snapshots are one, and an AI can write one for a program we don't know.
 * Its IDs only have to fit together. Unpacking gives everything new ones.
 */
export const PARCEL_VERSION = 1;
export const PARCEL_LIMITS = { tables: 1000, fields: 1000, views: 1000, people: 100_000, pictures: 10_000, left: 10_000, lineBytes: 8_000_000, describeBytes: 32_000_000 } as const;

const fieldId = idSchema('field');
/** Names in other programs can be longer, or there twice. Unpacking makes them fit and says so. */
const anyName = z.string().max(2000);
/**
 * Options and settings are checked by the same code as those of a request, when it is unpacked. Options are as they are stored (`FIELD_OPTIONS`), and
 * what the server works out may be left out: `result` of a formula, and for a link everything but `tableId`. Two links are one if each has the other as `reverseFieldId`.
 */
const unchecked = z.unknown();

const parcelFieldSchema = z.strictObject({
  id: fieldId, name: anyName, description: z.string().max(20_000).default(''), type: z.enum(FIELD_TYPES), options: unchecked,
  /** What new records begin with (`fieldDefaultSchema`). A value is as in a cell. */ default: unchecked.optional(),
  /** Values of this field are worked out here, and the other program's are in `shown` to compare them. */ compare: z.boolean().default(false),
});
export type ParcelField = z.infer<typeof parcelFieldSchema>;

const parcelTableSchema = z.strictObject({
  id: idSchema('table'), name: anyName, description: z.string().max(20_000).default(''), primaryFieldId: fieldId,
  fields: z.array(parcelFieldSchema).min(1).max(PARCEL_LIMITS.fields),
  views: z.array(z.strictObject({ id: idSchema('view'), name: anyName, config: unchecked, locked: z.boolean().default(false) })).max(PARCEL_LIMITS.views),
  /** The number that the next record gets. null: one more than the highest. */ nextNumber: z.int().min(1).nullable().default(null),
  records: z.int().min(0),
});
export type ParcelTable = z.infer<typeof parcelTableSchema>;

/** What is counted on both sides. Only what comes along can be counted here, so `there` has to come from whoever read the other program. */
export type Counted = 'tables' | 'fields' | 'views' | 'records' | 'comments' | 'links' | 'files' | 'automations' | 'interfaces' | 'pages';
const amount = z.int().min(0).optional();
const countedSchema = z.strictObject({
  tables: amount, fields: amount, views: amount, records: amount, comments: amount, links: amount, files: amount, automations: amount, interfaces: amount, pages: amount,
} satisfies Record<Counted, typeof amount>);

/** One file in a cell. `path`: its name in `files`, made by the reader and never by the other program. Long, so it can't be a name like "con" that Windows keeps for itself. */
export const parcelFileSchema = z.strictObject({
  path: z.string().regex(/^[a-z0-9]{16,64}$/), filename: z.string().min(1).max(1000), size: z.int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type ParcelFile = z.infer<typeof parcelFileSchema>;

const wholeSchema = z.strictObject({
  format: z.enum(['toastable-parcel', /** Until 0.6.0. */ 'sharetable-parcel']), version: z.literal(PARCEL_VERSION),
  from: z.strictObject({ program: z.string().min(1).max(100), id: z.string().max(200).nullable(), readAt: z.iso.datetime() }),
  base: z.strictObject({ name: nameSchema(255), timeZone: timeZoneSchema, look: baseLookSchema.optional() }),
  /** Of the looks in here. Left out without any, so that older versions can read the rest. */
  pictures: z.array(z.strictObject({ id: idSchema('picture'), file: parcelFileSchema })).max(PARCEL_LIMITS.pictures).optional(),
  /** Matched with the people here by address, if whoever imports it wants that. Without a match a person stays as a name. */
  people: z.array(z.strictObject({ id: idSchema('user'), name: z.string().max(500), email: z.string().max(500).nullable() })).max(PARCEL_LIMITS.people),
  tables: z.array(parcelTableSchema).max(PARCEL_LIMITS.tables),
  /** Switched off when they arrive, whatever they were. `published`: what runs once it is switched on. null: it was never published. */
  automations: z.array(z.strictObject({
    id: idSchema('automation'), name: anyName, description: z.string().max(20_000).default(''), section: z.string().max(200).default(''),
    draft: unchecked, published: unchecked.default(null), parallelRuns: z.int().min(1).max(10).default(1),
  })).max(5000),
  interfaces: z.array(z.strictObject({ id: idSchema('interface'), name: anyName, description: z.string().max(20_000).default(''), picture: interfacePictureSchema.optional(),
    look: interfaceLookSchema.optional(), navigation: interfaceNavigationSchema.optional(),
    pages: z.array(z.strictObject({ id: idSchema('page'), name: anyName, draft: unchecked, /** What readers see. null: they don't see the page. */ published: unchecked.default(null) })).max(500) })).max(500),
  /** Extensions beside the tables. `use`: `extensionUseSchema`. The extension itself belongs to the workspace and stays there. */
  extensionPlaces: z.array(z.strictObject({ id: idSchema('extensionPlace'), name: anyName, use: unchecked })).max(500).optional(),
  left: z.array(leftOutSchema).max(PARCEL_LIMITS.left),
  /** How much the other program had, also of what the reader had to leave out. A link with two sides counts once. Without a number, what stands in the parcel is counted. */ counted: countedSchema.optional(),
});
/** Counted first, because looking at millions of fields one by one would already take too long. */
function hasTooMany(given: unknown, times: number): boolean {
  const tables = typeof given === 'object' && given !== null && 'tables' in given && Array.isArray(given.tables) ? given.tables as unknown[] : [];
  let [fields, computed] = [0, 0];
  for (const table of tables) {
    const own = typeof table === 'object' && table !== null && 'fields' in table && Array.isArray(table.fields) ? table.fields as unknown[] : [];
    fields += own.length;
    if (fields > BASE_LIMITS.fields * times) return true;
    for (const field of own) if (typeof field === 'object' && field !== null && 'type' in field && isWorkedOut(field as { type: string })) computed += 1;
  }
  return computed > BASE_LIMITS.computed * times;
}
const schemaFor = (times: number) => z.unknown().refine((given) => !hasTooMany(given, times), { error: TOO_MANY_FIELDS, path: ['tables'], abort: true }).pipe(wholeSchema);
export const parcelSchema = schemaFor(1);
/** For snapshots, which can have more than a base takes: tables from the trash go along, and what came in at the limit got names for its records. */
export const snapshotSchema = schemaFor(2);
export type Parcel = z.infer<typeof parcelSchema>;

/** `text`: people in it stand as `mentionOf` writes them. A reply names a comment that stands before it, and belongs to the thread of that one. */
const parcelCommentSchema = z.strictObject({
  id: idSchema('comment'), replyTo: idSchema('comment').nullable().default(null), author: idSchema('user'), at: z.iso.datetime(), editedAt: z.iso.datetime().nullable().default(null), text: z.string().min(1).max(200_000),
});
export type ParcelComment = z.infer<typeof parcelCommentSchema>;

/**
 * Cells as they are stored here (`StoredCell`): option IDs, people's IDs, record IDs. A file is a `parcelFileSchema`. Of fields that the server fills, only
 * "last modified" of certain fields has a cell. A link may stand on one side or on both; the order on each side is that of its own list.
 */
export const parcelRecordSchema = z.strictObject({
  id: idSchema('record'), number: z.int().min(1).optional(), createdAt: z.iso.datetime(), createdBy: idSchema('user').nullable().default(null),
  modifiedAt: z.iso.datetime().optional(), modifiedBy: idSchema('user').nullable().default(null),
  cells: z.record(z.string(), z.unknown()),
  /** When a field was last edited, for formulas that ask about it. */ editedAt: z.record(z.string(), z.iso.datetime()).optional(),
  /**
   * What the other program showed in fields that are worked out, as text or a list of texts. Numbers as they are, without a currency or rounding, dates in ISO form, linked records by their ID or name.
   * A field that is missing in it was empty there. Without any `shown` nothing is known about the record, and it isn't compared.
   */
  shown: z.record(z.string(), z.unknown()).optional(),
  /** Oldest first. */ comments: z.array(parcelCommentSchema).max(10_000).optional(),
});
export type ParcelRecord = z.infer<typeof parcelRecordSchema>;
