import { z } from 'zod';
import { timeZoneSchema } from '../model/dates.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import type { AccessNews } from './access.ts';
import type { AutomationAlert } from './automations.ts';
import type { InboxWarning } from './backups.ts';
import type { NamedUser } from './comments.ts';
import type { SyncNews } from './syncs.ts';

/** Records in one page of the inbox. */ export const INBOX_PAGE = 30;
/** Entries per record in the answer. `total` and `unread` count all. */ export const INBOX_ENTRIES = 20;
/** Characters of a comment in the inbox. */ export const INBOX_TEXT = 300;

/**
 * What a person is told. `mentions` (the default): mentions, replies to a comment of mine, records given to me. `following`: also comments on
 * records I follow. `all`: every comment in the base. `off`: nothing. A record beats its base, a base beats the general level.
 */
const [general, record] = [z.enum(['mentions', 'following', 'off']), z.enum(['mentions', 'following', 'off'])];
const base = z.enum(['mentions', 'following', 'all', 'off']);
export type GeneralLevel = z.infer<typeof general>;
export type RecordLevel = z.infer<typeof record>;
/** Every level there is. */
export type NotificationLevel = z.infer<typeof base>;
export const DEFAULT_LEVEL: GeneralLevel = 'mentions';

/** `atOnce`: five minutes after the first news about a record, everything about it in one mail; with news about many records, one mail for all. `daily`: one mail at 8 in the morning. */
const email = z.enum(['off', 'atOnce', 'daily']);
export type EmailChoice = z.infer<typeof email>;

/** Only what is sent is changed. `timeZone` is for the daily mail; null: that of the server. */
export const updateNotificationSettingsSchema = z.strictObject({ general: general.optional(), email: email.optional(), timeZone: timeZoneSchema.nullable().optional() });
export interface NotificationSettings {
  general: GeneralLevel;
  /** Bases with a level of their own. Only those the person can open now. */ bases: { baseId: Id<'base'>; level: NotificationLevel }[];
  email: EmailChoice; timeZone: string | null;
  /** An admin has entered a mail server. Without one the choice is kept, but nothing is sent. */ emailPossible: boolean;
}

/** null: as the general level says. */
export const setBaseLevelSchema = z.strictObject({ level: base.nullable() });
export interface BaseNotifications { /** Of this base. */ level: NotificationLevel | null; /** What counts. */ effective: NotificationLevel }

/** Only what is sent is changed. `level` null: as the base says. Muting a record is the level `off`. */
export const setRecordNotificationsSchema = z.strictObject({ following: z.boolean().optional(), level: record.nullable().optional() });
export interface RecordNotifications { following: boolean; /** Of this record. */ level: RecordLevel | null; /** What counts. */ effective: NotificationLevel }

/** `mention`, `reply` (to a comment of mine), `assigned` (someone put me into a field for people), `comment` (by following, or `all`). */
export type NotificationReason = 'mention' | 'reply' | 'assigned' | 'comment';
export interface InboxEntry {
  id: Id<'notification'>; reason: NotificationReason; at: string; read: boolean;
  /** null: an automation, a form or a link without sign-in, or the server itself. */ by: NamedUser | null;
  /** Somebody without an account did it, with the link of this name. Only for people of the base. */ link?: string;
  /** For all reasons but `assigned`. `text` as it is now, cut at `INBOX_TEXT` characters; `mentions` are names for it. */
  comment: { id: Id<'comment'>; replyTo: Id<'comment'> | null; text: string; mentions: NamedUser[] } | null;
  /** For `assigned`. */ field: { id: Id<'field'>; name: string } | null;
}
export interface InboxRecord {
  baseId: Id<'base'>; baseName: string; tableId: Id<'table'>; /** With `page`, the name of the page. */ tableName: string; recordId: Id<'record'>;
  /** This person doesn't see the record in the base but on this page, so that is where it leads (`pageAddress`). */
  page?: { interfaceId: Id<'interface'>; pageId: Id<'page'>; /** Its place on a dashboard, else null. */ item: number | null };
  /** null: the person can't read the field with the name. */ name: string | null;
  /** The level of this record is `off`. */ muted: boolean;
  unread: number; total: number; /** Newest first. */ entries: InboxEntry[];
}
/** Records with something unread first, then the others, each part with the newest first. `next` can bring a record again that was read meanwhile. */
export interface InboxPage {
  records: InboxRecord[]; /** Entries, not records. An alert counts once, however often its automation failed. */ unread: number;
  /** Only with the first page: failed automations of bases this person owns, unread ones first. */ alerts: AutomationAlert[];
  /** Only with the first page, and for who manages the settings: no good backup, little space. */ warnings: InboxWarning[];
  /** Only with the first page: syncs that rest, and records that a sync took out of a copy. Unread ones first. */ syncs: SyncNews[];
  /** Only with the first page: what automations tell this person, unread ones first. */ messages: AutomationMessage[];
  /** Only with the first page: roles and permissions somebody gave this person, unread ones first. */ access: AccessNews[];
  /** The newest entry. Send it with "mark read", so nothing that came later counts as read. null: there are no entries. */ upTo: Id<'notification'> | null;
  next: string | null;
}
/** What an automation tells this person. A value that they can't see any more, or never could, is "…" in `text`. */
export interface AutomationMessage {
  id: Id<'notification'>; baseId: Id<'base'>; baseName: string; text: string; at: string; unread: boolean;
  /** null: it leads to none, or not one that they can open. */ record: Pick<InboxRecord, 'tableId' | 'recordId' | 'page' | 'name'> | null;
}
export interface UnreadCount { unread: number }

const alerts = z.array(idSchema('run')).max(500);
const warnings = z.array(z.string().max(60)).max(20);
const access = z.array(idSchema('notification')).max(500);
const syncs = z.array(idSchema('notification')).max(500);
const messages = z.array(idSchema('notification')).max(500);
/** `before`: the `next` of the page before. */
export const listInboxSchema = z.strictObject({ before: z.string().regex(/^[ur]\.ntf[A-Za-z0-9]{14}\.ntf[A-Za-z0-9]{14}$/).optional() });
/** Some entries, everything about a record, everything, alerts, warnings, news of syncs or access, or messages of automations. `upTo` comes from the list: newer entries stay unread. Someone else's and unknown entries are passed over.
 * `alerts` names the runs of the alerts on the screen: an automation that has failed again since then stays unread. */
export const markReadSchema = z.union([
  z.strictObject({ ids: z.array(idSchema('notification')).min(1).max(500) }),
  z.strictObject({ recordId: idSchema('record'), upTo: idSchema('notification') }),
  z.strictObject({ all: z.literal(true), upTo: idSchema('notification').nullable(), alerts: alerts.default([]), warnings: warnings.default([]), syncs: syncs.default([]), messages: messages.default([]), access: access.default([]) }),
  z.strictObject({ alerts: alerts.min(1) }),
  z.strictObject({ warnings: warnings.min(1) }),
  z.strictObject({ syncs: syncs.min(1) }),
  z.strictObject({ messages: messages.min(1) }),
  z.strictObject({ access: access.min(1) }),
]);
export type MarkRead = z.infer<typeof markReadSchema>;
export type MarkReadInput = z.input<typeof markReadSchema>;
