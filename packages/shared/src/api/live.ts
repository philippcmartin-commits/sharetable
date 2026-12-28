import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { LIVE_LIMITS } from './liveLimits.ts';
import type { Id } from '../model/ids.ts';
import type { ApiRecord } from './records.ts';
import { phrase } from '../language/speech.ts';

/** WebSocket for open screens. Only with the session cookie, from our own pages. */
/** A page as the door of a table (decision 017), with the parts of `doorSchema`. */
const liveDoorSchema = z.strictObject({ page: idSchema('page'), item: z.int().min(0).max(39).optional(), draft: z.literal('1').optional() });
export type LiveDoor = z.infer<typeof liveDoorSchema>;
/**
 * Replaces everything this connection watched before; of several sent quickly only the last counts. `records` are those on the screen; only for
 * them "gone" is sent. Every ID that the person can't see is answered with "gone", whether it is hidden, deleted or never existed.
 * `door`: the table as this page shows it, with its records, fields and nothing else. One table can stand here with several doors, and each message says for which one it is.
 * Whoever shows interfaces watches their base, if need be without tables, to hear when they change.
 * To miss nothing, watch the table, wait for "watching", query, and watch again with the records of each answer and each record that came by itself.
 */
const watchSchema = z.strictObject({
  type: z.literal('watch'), baseId: idSchema('base'),
  tables: z.array(z.strictObject({ tableId: idSchema('table'), door: liveDoorSchema.optional(), records: z.array(idSchema('record')).max(LIVE_LIMITS.records) })).max(LIVE_LIMITS.tables),
}).refine(({ tables }) => tables.reduce((sum, table) => sum + table.records.length, 0) <= LIVE_LIMITS.records, phrase('Too many records'));
/** Everything a client can send. */
export const liveRequestSchema = watchSchema;
export type LiveRequest = z.infer<typeof liveRequestSchema>;

/**
 * Order: every message and every answer with records has `readAt`. Keep it for each record and each table on the screen, and take over only what
 * is newer. So an answer that comes late never overwrites a message:
 * - "records" beats an older answer for the records it names. A record that is "gone" stays away, also if an older answer still has it.
 * - After "table", "structure" and "access", an answer older than the message doesn't count. Ask again.
 * The same revision doesn't mean the same content: names of linked records change without one. Times are only comparable while the connection
 * lasts; after a new one fetch everything.
 */
export type LiveMessage = LiveNews & { readAt: number };
type LiveNews =
  /** Connected. */ | { type: 'ready' }
  /**
   * The newest request counts from here on. `tables`: those that were not watched before. Wait for it before you read them the first time;
   * an answer that is older may miss a change.
   */
  | { type: 'watching'; baseId: Id<'base'>; tables: Id<'table'>[]; /** The same for tables behind a page. */ pages?: { tableId: Id<'table'>; door: LiveDoor }[] }
  /** `changed`: as in the answer to a query, with field IDs as keys and all fields the person can read. `gone`: watched records that are deleted or out of sight. Can name a record twice. */
  | { type: 'records'; tableId: Id<'table'>; door?: LiveDoor; changed: ApiRecord[]; gone: Id<'record'>[] }
  /** Too much changed, or the limit for records in live updates is used up: fetch the records again. Can come several times in a row, so wait a moment first. */
  | { type: 'table'; tableId: Id<'table'>; door?: LiveDoor }
  /** Something in the answer to "read base" or in a watched page is different, or values were converted with a field: fetch the base or the page, and the records on the screen again. Such values are not sent. */
  | { type: 'structure'; baseId: Id<'base'> }
  /** Rights changed, "view as" began or ended, or the base is gone: fetch everything again. */ | { type: 'access' }
  /** `count`: how many comments the record has now. */ | { type: 'comments'; tableId: Id<'table'>; recordId: Id<'record'>; count: number; door?: LiveDoor }
  /** Interfaces or pages of the base that this person can open were made, renamed, moved, published, taken back or removed, or a draft was saved that they may see: fetch the list and the open page again. */
  | { type: 'interfaces'; baseId: Id<'base'> }
  /** The number at the bell is another one now. Comes without a watch too, and says nothing about the reason. Ask for the number once after "ready". `again`: an automation has failed that may stand
      there unread already, so the number can be the same. */
  | { type: 'inbox'; unread: number; again?: true }
  /** For whoever may build automations in the watched base: one was made, changed, published, switched, paused or removed. Fetch the list again. */ | { type: 'automationsChanged'; baseId: Id<'base'> }
  /** For the same people: these runs are new, have started or are over. An empty list: too many to name, so fetch the history again. */
  | { type: 'runChanged'; baseId: Id<'base'>; runs: { automationId: Id<'automation'>; runId: Id<'run'> }[] };
