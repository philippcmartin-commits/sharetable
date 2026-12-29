import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { checked, groupOf, operandSchema } from '../model/filters.ts';
import { OPERATORS } from '../model/operators.ts';
import type { ReadCell, ReadLink } from '../model/cells.ts';
import type { Cause } from '../model/events.ts';
import { MAX_BATCH, READ_LIMITS } from './recordLimits.ts';
import { phrase } from '../language/speech.ts';

/** Keys are field IDs or names. A name that two fields share is refused, not guessed. */
const cells = z.record(z.string().min(1).max(255), z.unknown());
const changedCells = cells.refine((fields) => Object.keys(fields).length > 0, phrase('No field to change'));
const recordId = idSchema('record');
const writeOptions = {
  /** Turns text into options, links and dates, and creates missing select options if the user may change fields. */
  convertText: z.boolean().default(false),
  /** Names in the answer instead of IDs. */ namesInAnswer: z.boolean().default(false),
};

const field = z.string().min(1).max(255);
/** Like a view's filter, but fields can be named by ID or name. */
export const namedFilter = checked(groupOf(z.strictObject({ field, operator: z.enum(OPERATORS), value: operandSchema.optional() })), { actor: true, empty: true });

/**
 * A view brings its filter, groups, sort and visible fields. The own filter applies in addition; own sort and fields replace those of the view.
 * `search` looks in the fields of the answer. For the next page send the same request with the cursor.
 * An unknown or expired cursor is `invalidRequest` with the path ["cursor"]: start again without it.
 */
export const queryRecordsSchema = z.strictObject({
  viewId: idSchema('view').optional(),
  filter: namedFilter.optional(),
  search: z.string().max(200).optional(),
  sort: z.array(z.strictObject({ field, direction: z.enum(['asc', 'desc']) })).max(10).optional(),
  fields: z.array(field).max(500).optional(),
  /** Default 100. Without the export permission a larger number is cut to the limit. */ pageSize: z.int().min(1).max(READ_LIMITS.pageWithExport).optional(),
  cursor: z.string().max(500).optional(),
  namesInAnswer: z.boolean().default(false),
});
export const createRecordsSchema = z.strictObject({ records: z.array(z.strictObject({ fields: cells })).min(1).max(MAX_BATCH), ...writeOptions });
export const updateRecordsSchema = z.strictObject({
  records: z.array(z.strictObject({
    id: recordId, fields: changedCells,
    /** Refuse with "conflict" if one of the sent fields changed since this revision. */ ifRevision: z.int().min(0).optional(),
  })).min(1).max(MAX_BATCH),
  ...writeOptions,
});
export const upsertRecordsSchema = z.strictObject({
  matchBy: z.array(z.string().max(255)).min(1).max(5), records: z.array(z.strictObject({ fields: cells })).min(1).max(MAX_BATCH), ...writeOptions,
});
export const duplicateRecordsSchema = z.strictObject({ ids: z.array(recordId).min(1).max(MAX_BATCH) });
/** `links`: the whole new content of the cell. One with a name is made in the other table, with this text in its first field. */
export const linkNewRecordsSchema = z.strictObject({
  links: z.array(z.union([z.strictObject({ id: recordId }), z.strictObject({ name: z.string().trim().min(1).max(1000) })])).min(1).max(10_000)
    .refine((links) => links.filter((one) => 'name' in one).length <= MAX_BATCH, phrase('At most 50 new records at once')),
  ifRevision: z.int().min(0).optional(),
});
export const deleteRecordsSchema = z.strictObject({ ids: z.array(recordId).min(1).max(MAX_BATCH) });

export interface ApiRecord {
  id: string; number: number; revision: number; createdAt: string; fields: Record<string, unknown>;
  /** Through a page: what its buttons open for this record, by the ID of the button. null: nothing. */ buttons?: Record<string, unknown>;
  /** Through a page: fields that a condition hides now, as far as the browser can't work that out. */ hides?: Id<'field'>[];
}
/** Fields that a condition of the view hides in the window of this record, as far as the browser can't work that out. */
export interface HiddenFieldsAnswer { fieldIds: Id<'field'>[] }
/**
 * When the server read this, in milliseconds since 1970 with fractions. Only for putting answers and live messages in order, see `LiveMessage`.
 */
export interface ReadAt { readAt: number }
export interface QueryAnswer extends ReadAt { records: ApiRecord[]; cursor: string | null }
export interface RecordAnswer extends ApiRecord, ReadAt {}
/** For a token that adds and doesn't read: the ID, and the fields exactly as they were sent. */
interface AddedRecord { id: string; fields: Record<string, unknown> }
/**
 * In the order of the request. A record that the person can no longer see after their own change is saved and left out here.
 * `added`: in place of `records`, which are none then, if a token created them that doesn't read this table.
 */
export interface WriteAnswer extends ReadAt { records: ApiRecord[]; created?: string[]; added?: AddedRecord[] }
/** `leftOut`: fields of which something did not come along, for example a link that only one record can have. */
export interface DuplicateAnswer extends WriteAnswer { leftOut: string[] }
export interface DeleteAnswer { ids: string[] }

/** `before` is the `next` of the page before. */
export const recordHistorySchema = z.strictObject({ before: z.string().min(1).max(200).optional() });
/** Values as in ApiRecord, with the names of today. `tooLong`: it changed, but the values were not kept. */
export type HistoryChange = { from: ReadCell; to: ReadCell } | { added: ReadLink[]; removed: ReadLink[] } | { tooLong: true };
export interface HistoryEntry {
  /** For `restoreValue`. Another one at each reading, and unknown after a restart of the server. */ id: string;
  at: string; kind: 'recordCreated' | 'recordUpdated' | 'recordDeleted' | 'recordRestored';
  /** null: an automation, the server itself or a form without sign-in. */ by: { id: string; name: string } | null;
  via: Exclude<Cause['via'], 'clock'>;
  /** With "ai": the name of the token, for whoever may know who did it. */ tokenName?: string;
  /** The link it came through, for whoever may see the links of this table. Missing for everyone else, and when the link is deleted. */ formLink?: { id: Id<'formLink'>; name: string };
  /** With "link": its name, for people of the base. Missing for everyone else, and when the link is deleted. */ viewLink?: string;
  /** By field ID. Only what the person can see now. */ changes: Record<string, HistoryChange>;
}
/**
 * Brings back one value of a history entry. `side`: the value before that change or the one after it. For links it is the list of that time, without records that are gone by now.
 * It is a change like any other: the same rights, an entry of its own, and `ifRevision` as in `updateRecords`.
 */
export const restoreValueSchema = z.strictObject({
  entry: z.string().min(1).max(200), fieldId: idSchema('field'), side: z.enum(['before', 'after']).default('before'), ifRevision: z.int().min(0).optional(),
});
/** Newest first. `next`: there is more, send it as `before`. */
export interface HistoryAnswer { entries: HistoryEntry[]; next: string | null }
