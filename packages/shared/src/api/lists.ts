import { z } from 'zod';
import type { ReadCell } from '../model/cells.ts';
import { MAX_CONDITIONS, areFewConditions } from '../model/filterGroups.ts';
import { idSchema } from '../model/ids.ts';
import { SUMMARIES } from '../model/summaries.ts';
import { LIST_LIMITS } from './recordLimits.ts';
import { namedFilter, queryRecordsSchema } from './records.ts';
import type { ApiRecord, ReadAt } from './records.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';

const field = z.string().min(1).max(255);

/**
 * For a screen that jumps to any place of a long table (decision 011). Without `list` the server works out the whole order and answers with
 * its secret, the count, groups and summaries. With it, send the same request again: only the places from `start` on come back.
 * An unknown `list` is `invalidRequest` with the path ["list"]: it was forgotten, or view, rules or rights changed. Open it again.
 */
export const listRecordsSchema = queryRecordsSchema.omit({ cursor: true, pageSize: true, namesInAnswer: true }).extend({
  /** Replaces the groups of the view. */ group: z.array(z.strictObject({ field, direction: z.enum(['asc', 'desc']) })).max(3).optional(),
  summaries: z.array(z.strictObject({ field, kind: z.enum(SUMMARIES) })).max(LIST_LIMITS.summaries).default([]),
  /** Replaces the conditions by which the view gives colours. */
  colors: z.array(namedFilter).max(30).refine(areFewConditions, refusal(phrase('At most {count} conditions for all colours together', { count: MAX_CONDITIONS }))).optional(),
  /** Language and country of whoever looks at the list, such as "de" or "de-AT". The search then also finds numbers and dates as the screen shows them there, not only as the API writes them. */
  place: z.string().regex(/^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/).optional(),
  list: z.string().max(100).optional(),
  start: z.int().min(0).default(0),
  /** Without the export permission a larger number is cut to the page limit. */ size: z.int().min(0).max(LIST_LIMITS.window).default(100),
  /** Only when opening: begin this many places before the record, if it is in the list. */ near: z.strictObject({ id: idSchema('record'), lead: z.int().min(0).max(LIST_LIMITS.window) }).optional(),
  /** Only when opening: these are in the list too if the person can see them, whatever filter and search say. For a record that was just made. */ keep: z.array(idSchema('record')).max(10).optional(),
  /** Only when opening: this list isn't needed any more. */ replaces: z.string().max(100).optional(),
});

/** Of numbers a number, of dates a text in ISO form. null: nothing to summarise. */
export type SummaryValue = number | string | null;
export interface ListGroup {
  /** 0: the outermost. */ level: number;
  /** What the records have in common, as in a record. */ value: ReadCell;
  start: number; count: number;
  /** In the order of the request. */ summaries: SummaryValue[];
}
export interface ListHead {
  list: string; count: number;
  /** In the order of the list, a group before those inside of it. null: too many. Without the levels that this person can't read. */ groups: ListGroup[] | null;
  summaries: SummaryValue[];
  /** Those of `keep` that would not be here without it. */ outside?: string[];
}
export interface ListAnswer extends ReadAt {
  /** Only when opening. */ head: ListHead | null;
  start: number;
  /** Exactly the places asked for, up to the end of the list. null: that record is gone or out of sight by now. */ records: (ApiRecord | null)[];
  /** For each of them the number of the first colour rule that it matches. A rule without conditions matches nothing. Empty if there are no rules. */ colors: (number | null)[];
  /** How many comments the records of this answer have, by their IDs. Without those that have none, and missing where the person reads no comments. */ comments?: Record<string, number>;
}
