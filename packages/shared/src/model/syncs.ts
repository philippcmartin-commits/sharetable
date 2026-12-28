/**
 * A sync keeps a table of one base (the source) in another base (the copy), see decision 020.
 * How a field goes along. `same`: with its type. `link`: as a link, because the linked table is synced beside it. `files`: files of its own with the same content.
 * `names`: a link as the names of its records. `value`: a result, or what the server fills in. The last two never go back.
 */
export type SyncHow = 'same' | 'link' | 'files' | 'names' | 'value';
export const GOING_BACK: ReadonlySet<SyncHow> = new Set(['same', 'link', 'files']);

/**
 * Why a sync rests. `byPerson`: somebody paused it. `keeper`: whoever keeps it lacks a right by now. `sourceGone`: the source is in the trash or gone.
 * `conditions`: a field of its conditions is gone or can't be compared like that any more. `circle`: what it brings changes its own source, through other syncs, without
 * an end. `problem`: it failed several times in a row.
 */
export type SyncReason = 'byPerson' | 'keeper' | 'sourceGone' | 'conditions' | 'circle' | 'problem';

/** What a person is missing to make, change or keep a sync. In the source: */
export type SyncLack =
  | 'sourceAccess' | 'sourceExport' | /** Some records are hidden from them. */ 'sourceRecords' | /** A chosen field, or one of the conditions, that they don't see in full. */ 'sourceFields'
  | /** A field that goes back, which they can't edit. */ 'sourceEdit' | 'sourceCreate' | 'sourceDelete' | /** To take over new options. */ 'sourceStructure'
  /** In the base of the copy: */ | 'copyStructure' | 'copyAccess' | /** In a table that names are linked to, or in that link. */ 'copyRecords';

/** What a sync writes down. For the people who manage access in one of the two bases. */
export type SyncLogKind = 'made' | 'changed' | 'paused' | 'resumed' | 'takenOver' | 'compared'
  | /** Both sides changed a field, and the source won. */ 'conflict' | /** A record that could not be saved on the other side. */ 'skipped'
  | /** A record made or changed in the copy doesn't match the conditions, so it stays in the source only. */ 'left'
  | /** Type or options of a field followed the source. */ 'followed' | /** A field is an ordinary one now: its source is gone, or what it links to isn't synced any more. */ 'released'
  | /** A name belongs to several records here, so it is not linked. */ 'namesShared'
  | /** The record with this name takes only one link, and another record has it. */ 'namesTaken' | /** A link here doesn't follow the names of the source any more. */ 'namesEnded';
