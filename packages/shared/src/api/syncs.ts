import { z } from 'zod';
import type { NamedUser } from './comments.ts';
import type { FieldType } from '../model/fields.ts';
import { storedFilterSchema } from '../model/filters.ts';
import type { FilterGroup } from '../model/filters.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { timeZoneSchema } from '../model/dates.ts';
import type { SyncHow, SyncLack, SyncLogKind, SyncReason } from '../model/syncs.ts';
import { phrase } from '../language/speech.ts';

export const SYNC_LIMITS = {
  fields: 500, /** With this table as their source. */ ofTable: 50, /** Into it and out of it. */ ofBase: 200, /** Linked tables taken along in one go. */ along: 20, /** Links of the copy that follow names. */ names: 20,
  /** Syncs that one change goes through, one after the other. More than any honest chain has: after that it is a circle. */ passes: 30,
  /** Entries in one page of the log. */ logPage: 50, /** Kept for each sync. */ log: 1000,
} as const;

const chosen = z.strictObject({ fieldId: idSchema('field'), /** Changes in the copy go to the source. */ goesBack: z.boolean().default(false) });
const fields = z.array(chosen).min(1).max(SYNC_LIMITS.fields)
  .refine((list) => new Set(list.map(({ fieldId }) => fieldId)).size === list.length, phrase('A field can go along once'));
/** Without "current user", because they are the same for everyone. null: every record. */
const conditions = storedFilterSchema.nullable();
/** In which zone the copy shows a field whose source names none (decision 035). `source`: in that of the base of the source, also when it gets another one. */
const zone = z.strictObject({ fieldId: idSchema('field'), timeZone: z.union([z.literal('source'), timeZoneSchema]), /** Written into the field of the source, where it counts for every sync of it. */ inSource: z.boolean().default(false) });
export type SyncZoneChoice = z.output<typeof zone>;
const zones = z.array(zone).max(SYNC_LIMITS.fields).refine((list) => new Set(list.map(({ fieldId }) => fieldId)).size === list.length, phrase('A field can go along once'));
const may = { mayCreate: z.boolean(), mayDelete: z.boolean(), /** Options added in the copy. */ mayAddOptions: z.boolean() };

/** `fields` in the order they get in the copy. Its first field that can name records does so, unless the one that names them in the source goes along. */
const oneTable = {
  sourceTableId: idSchema('table'), /** Of the new table. Without one: as in the source. */ name: nameSchema(255).optional(), fields,
  conditions: conditions.default(null), mayCreate: may.mayCreate.default(false), mayDelete: may.mayDelete.default(false), mayAddOptions: may.mayAddOptions.default(false), zones: zones.default([]),
};
const alongSchema = z.strictObject(oneTable);
/** One table that gets a sync of its own. */ export type SyncedAlong = z.output<typeof alongSchema>;
/** Tables of the same base that a chosen link leads to. Each gets a sync of its own in the same moment, so the link stays one. */
const along = z.array(alongSchema).max(SYNC_LIMITS.along)
  .refine((list) => new Set(list.map(({ sourceTableId }) => sourceTableId)).size === list.length, phrase('A table can come along once'));
export const createSyncSchema = z.strictObject({ ...oneTable, along: along.default([]) });
export type CreateSync = z.output<typeof createSyncSchema>;
/** Only what is sent is changed. `fields` is the complete list. A field that isn't in it any more stays in the copy as an ordinary one with its values. */
export const changeSyncSchema = z.strictObject({
  fields: fields.optional(), conditions: conditions.optional(), mayCreate: may.mayCreate.optional(), mayDelete: may.mayDelete.optional(), mayAddOptions: may.mayAddOptions.optional(),
  /** Only for the fields in it. */ zones: zones.optional(),
  /** New syncs for tables that a link of this one leads to. Its names become links with it. Only for whoever keeps this sync. */ along: along.optional(),
});
export type ChangeSync = z.output<typeof changeSyncSchema>;

/** A new link in the copy that follows the names in one of its synced fields. Nothing of it goes to the source. */
export const linkSyncNamesSchema = z.strictObject({
  /** A field of the copy whose links are only names. */ namesFieldId: idSchema('field'),
  /** Where its records are, in the base of the copy. With a name: a new table. */ table: z.union([z.strictObject({ id: idSchema('table') }), z.strictObject({ name: nameSchema(255) })]),
  /** Names that this table doesn't have get a record there. */ makes: z.boolean(), /** Of the new link. */ name: nameSchema(255), /** A field on the other side, too. */ withReverse: z.boolean().default(true),
});
export type LinkSyncNames = z.output<typeof linkSyncNamesSchema>;
export interface LinkedSyncNames { fieldId: Id<'field'>; tableId: Id<'table'>; /** What others may learn by it. */ warnings: string[] }
/** Such a link. Both fields are those of the copy. */
export interface SyncNames { fieldId: Id<'field'>; namesFieldId: Id<'field'>; makes: boolean }

/** The base the copy would be in. */ export const syncOfferSchema = z.strictObject({ into: idSchema('base') });
/** `before` is the `next` of the page before. */ export const syncLogSchema = z.strictObject({ before: z.coerce.number().int().min(1).optional() });

/** What a table offers to this person. Fields they can't see are not in it. */
export interface SyncOffer {
  fields: {
    fieldId: Id<'field'>; /** null: it can't go along, like a button. */ how: SyncHow | null; /** Its type in the copy. */ type: FieldType | null; mayGoBack: boolean;
    /** What is missing for this field: `sourceFields` to take it along, `sourceEdit` to let it go back. */ missing: SyncLack[];
    /** A rule hides it, or something it shows, from somebody in the source. */ isLimited: boolean; /** Only for a link. */ link?: SyncOfferLink;
  }[];
  /** A rule or a role hides some of its records from somebody in the source, or lets them open this table only. */ isLimited: boolean;
  /** Of the two bases. null: this person can't make a sync there. */ zones: { source: string; copy: string } | null;
  /** What is missing for any sync of this table into this base. */ missing: SyncLack[];
  /** What is missing for each kind of change that may go back. */ missingFor: { mayCreate: SyncLack[]; mayDelete: SyncLack[]; mayAddOptions: SyncLack[] };
}

/** Where a link leads, and what is there already in the base of the copy. */
export interface SyncOfferLink {
  /** null: this person can't open that table. */ tableId: Id<'table'> | null; /** If it stays a link, whether this person could let it go back. */ mayGoBack: boolean;
  /** The table has a copy there already. `on`: kept by this person, so the link leads to it. `paused`: the same, once that sync goes on. `another`: somebody else keeps it. */
  copy: 'on' | 'paused' | 'another' | null;
}
/** One side of a sync as whoever asks may know it. */
export interface SyncPlace { baseId: Id<'base'>; baseName: string; tableId: Id<'table'>; tableName: string }
/** The same for the people of both bases. IDs of fields are only those of the side they can open. */
export interface SyncView {
  id: Id<'sync'>;
  /** `in`: the table of the asked base is the copy. `out`: it is the source. */ direction: 'in' | 'out';
  /** null: this person can't open the table, or it is in the trash. */ source: SyncPlace | null; copy: SyncPlace | null;
  state: 'on' | 'paused'; /** null while it is on. */ reason: SyncReason | null;
  /** With whose rights it works. null: the person can't be named here. */ keeper: NamedUser | null; isMine: boolean;
  fields: { sourceFieldId: Id<'field'> | null; fieldId: Id<'field'> | null; how: SyncHow; goesBack: boolean;
    /** What was chosen for a field whose source names no zone. */ zone?: SyncZoneChoice['timeZone'] }[]; /** There are more, which this person sees on neither side. */ hasHiddenFields?: true;
  /** null: none, or `hasHiddenConditions`. */ conditions: FilterGroup | null; /** There are some, about fields this person can't see. */ hasHiddenConditions?: true;
  mayCreate: boolean; mayDelete: boolean; mayAddOptions: boolean; /** Links of the copy that follow names, as far as this person sees both fields. */ names: SyncNames[];
  /** Fields with a time whose zone nobody has chosen, although the clocks of the two bases differ. null: there is nothing to ask. */ zones: SyncZones | null;
  /** While all records are compared, also when the copy is filled. `share`: from 0 to 1 in tenths, for whoever doesn't see all records of both tables. */
  progress: { done: number; total: number } | { share: number } | null;
  /** What this person is missing to change it, to let it go on or to take it over. Empty: they can. */ missing: SyncLack[];
}

/** The copy shows these times as the base of the source does, until somebody says otherwise. */
export interface SyncZones {
  /** Of the two bases. null: this person can't open that one. */ source: string | null; copy: string | null;
  /** This person may write a zone into the fields of the source. */ mayWrite: boolean; fields: { sourceFieldId: Id<'field'> | null; fieldId: Id<'field'> | null }[];
}

/** What happened. Record and field are those of the asked base. */
export interface SyncLogEntry {
  seq: number; at: string; kind: SyncLogKind;
  /** null: a round of the sync itself, or somebody who can't be named here. */ by: NamedUser | null; reason: SyncReason | null;
  /** `name` null: this person can't read it. */ record: { id: Id<'record'>; name: string | null } | null;
  field: { id: Id<'field'>; name: string } | null;
}
export interface SyncLogPage { entries: SyncLogEntry[]; next: number | null }
export interface CreatedSync {
  id: Id<'sync'>; tableId: Id<'table'>; /** Those of the tables that came along, in the order of the request. */ along: { id: Id<'sync'>; tableId: Id<'table'> }[]; /** What others may learn by it. */ warnings: string[];
}

/** In the description of a table that is a copy, for everyone who sees the table. */
export interface SyncedTable {
  id: Id<'sync'>; state: 'on' | 'paused';
  /** null: "another base". */ from: SyncPlace | null;
  /** The synced fields among those the person sees. Their type and options follow the source. */ fields: { fieldId: Id<'field'>; goesBack: boolean; /** A link in the source, only names here. */ isNames?: true }[];
  mayCreate: boolean; mayDelete: boolean; mayAddOptions: boolean; /** The person sees both fields. */ names: SyncNames[];
}

/**
 * In the inbox. `paused`: for the people who manage access in one of the two bases. `left`: records that this person made or changed in the copy
 * don't match its conditions, so they are only in the source now. `baseId` and `tableId` are those of the side the person can open.
 */
export interface SyncNews {
  id: Id<'notification'>; kind: 'paused' | 'left'; syncId: Id<'sync'>; baseId: Id<'base'>; baseName: string; tableId: Id<'table'>; tableName: string;
  reason: SyncReason | null; /** Records, for `left`. */ count: number; at: string; unread: boolean;
}
