import { AppError, GOING_BACK, phrase, SYNC_LIMITS } from '@toastable/shared';
import type { Field, FilterGroup, Id, SyncHow, SyncReason, SyncZoneChoice } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { rulesOf } from './names/rows.ts';
import type { NamesRule } from './names/rows.ts';

type SyncId = Id<'sync'>;
type ZoneChoice = SyncZoneChoice['timeZone'];
/** The two ends of a sync. */
export type Side = 'source' | 'copy';
export interface End { readonly baseId: Id<'base'>; readonly tableId: Id<'table'> }
export interface SyncField {
  /** Its short name in the fingerprints. */ readonly slot: number; readonly sourceId: Id<'field'>; readonly copyId: Id<'field'>; readonly how: SyncHow;
  /** Changes in the copy go to the source. */ readonly goesBack: boolean;
  /** As it was chosen. It counts as soon as the field can go back, for example when its link becomes one here too. */ readonly wantsBack: boolean;
  /** The zone somebody chose for times whose source names none, `source` for that of its base. null: nobody has. */ readonly zone: ZoneChoice | null;
  /** Of a select: the options both sides had the last time. */ readonly options: ReadonlySet<string>;
}
export interface Sync {
  readonly id: SyncId; readonly source: End; readonly copy: End; readonly keeperId: Id<'user'>; /** null: every record. */ readonly conditions: FilterGroup | null;
  readonly mayCreate: boolean; readonly mayDelete: boolean; readonly mayAddOptions: boolean;
  /** null: it is on. */ readonly reason: SyncReason | null;
  /** Events up to this one have been looked at. */ readonly seenSeq: number; /** Above 0: all records have to be compared. */ readonly compareAll: number;
  /** Of a change up to this event nobody counts any more through how many syncs it came. */ readonly countsFrom: number;
  /** The names in the tables of `names` are known as they were after this event. */ readonly namesSeq: number;
  readonly basis: string | null; readonly days: string | null;
  readonly fields: readonly SyncField[];
  /** Links of the base of the copy that follow names of the source. */ readonly names: readonly NamesRule[];
}

const FIELDS = 'SELECT slot, source_field_id, field_id, how, goes_back, options, time_zone FROM sync_fields WHERE sync_id = ? ORDER BY slot';
function syncFrom(db: Database, row: Row): Sync {
  const id = row['id'] as SyncId;
  return {
    id, source: { baseId: row['source_base_id'] as Id<'base'>, tableId: row['source_table_id'] as Id<'table'> }, copy: { baseId: row['base_id'] as Id<'base'>, tableId: row['table_id'] as Id<'table'> },
    keeperId: row['keeper_id'] as Id<'user'>, conditions: row['conditions'] === null ? null : JSON.parse(String(row['conditions'])) as FilterGroup,
    mayCreate: row['may_create'] === 1, mayDelete: row['may_delete'] === 1, mayAddOptions: row['may_add_options'] === 1, reason: row['reason'] as SyncReason | null,
    seenSeq: Number(row['seen_seq']), compareAll: Number(row['compare_all']), countsFrom: Number(row['counts_from']), namesSeq: Number(row['names_seq']), basis: row['basis'] as string | null, days: row['days'] as string | null,
    fields: prepared(db, FIELDS).all(id).map((field) => {
      const [how, wantsBack] = [field['how'] as SyncHow, field['goes_back'] === 1];
      return {
        slot: Number(field['slot']), sourceId: field['source_field_id'] as Id<'field'>, copyId: field['field_id'] as Id<'field'>, how, wantsBack, goesBack: wantsBack && GOING_BACK.has(how), zone: field['time_zone'] as ZoneChoice | null,
        options: new Set(field['options'] === null ? [] : JSON.parse(String(field['options'])) as string[]),
      };
    }),
    names: rulesOf(db, id),
  };
}
const ALL = 'SELECT * FROM syncs';
export const readSync = (db: Database, id: SyncId): Sync | null => { const row = prepared(db, `${ALL} WHERE id = ?`).get(id); return row ? syncFrom(db, row) : null; };
/** The one whose copy this table is. */
export const syncInto = (db: Database, tableId: Id<'table'>): Sync | null => { const row = prepared(db, `${ALL} WHERE table_id = ?`).get(tableId); return row ? syncFrom(db, row) : null; };
/** In the order they were made. */
export const syncsOfBase = (db: Database, baseId: Id<'base'>): Sync[] => prepared(db, `${ALL} WHERE base_id = ?1 OR source_base_id = ?1 ORDER BY seq`).all(baseId).map((row) => syncFrom(db, row));
/** Between the same two bases, kept by the same person: the ones whose links can lead from one to the other. The oldest first. */
export const syncsBeside = (db: Database, { source, copy, keeperId }: Pick<Sync, 'source' | 'copy' | 'keeperId'>): Sync[] =>
  prepared(db, `${ALL} WHERE base_id = ? AND source_base_id = ? AND keeper_id = ? ORDER BY seq`).all(copy.baseId, source.baseId, keeperId).map((row) => syncFrom(db, row));
/** Those of them that are on. Only they may get anything from the source, whoever does the work, and only to their copies a link may lead anew. */
export const workingBeside = (db: Database, sync: Pick<Sync, 'source' | 'copy' | 'keeperId'>): Sync[] => syncsBeside(db, sync).filter(({ reason }) => reason === null);
export const runningSyncs = (db: Database): SyncId[] => prepared(db, "SELECT id FROM syncs WHERE state = 'on' ORDER BY seq").all().map((row) => row['id'] as SyncId);

export const runningSyncsOf = (db: Database, baseId: Id<'base'>): SyncId[] =>
  prepared(db, "SELECT id FROM syncs WHERE state = 'on' AND (base_id = ?1 OR source_base_id = ?1) ORDER BY seq").all(baseId).map((row) => row['id'] as SyncId);

/** Each one is asked after every change of its two bases, so their number is what a change costs. */
export function needRoom(db: Database, source: End, into: Id<'base'>): void {
  const count = (where: string, id: string): number => Number(prepared(db, `SELECT count(*) AS count FROM syncs WHERE ${where}`).get(id)?.['count']);
  if (count('source_table_id = ?', source.tableId) >= SYNC_LIMITS.ofTable) {
    throw new AppError('conflict', phrase('A table can be the source of {ofTable} syncs at most. End one that nobody needs any more', { ofTable: String(SYNC_LIMITS.ofTable) }));
  }
  if ([source.baseId, into].some((id) => count('base_id = ?1 OR source_base_id = ?1', id) >= SYNC_LIMITS.ofBase)) {
    throw new AppError('conflict', phrase('A base can have {ofBase} syncs at most, in both directions together. End one that nobody needs any more', { ofBase: String(SYNC_LIMITS.ofBase) }));
  }
}

interface NewSync extends Pick<Sync, 'id' | 'source' | 'copy' | 'keeperId' | 'conditions' | 'mayCreate' | 'mayDelete' | 'mayAddOptions'> { now: string }
export function insertSync(db: Database, sync: NewSync): void {
  prepared(db, `INSERT INTO syncs (id, source_base_id, source_table_id, base_id, table_id, keeper_id, conditions, may_create, may_delete, may_add_options, state, seen_seq, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'on', ?, ?)`)
    .run(sync.id, sync.source.baseId, sync.source.tableId, sync.copy.baseId, sync.copy.tableId, sync.keeperId, sync.conditions && JSON.stringify(sync.conditions),
      Number(sync.mayCreate), Number(sync.mayDelete), Number(sync.mayAddOptions), newestEvent(db), sync.now);
}
export function insertSyncField(db: Database, id: SyncId, field: { sourceId: Id<'field'>; copyId: Id<'field'>; how: SyncHow; wantsBack: boolean; zone: ZoneChoice | null }): void {
  const slot = Number(prepared(db, 'UPDATE syncs SET next_slot = next_slot + 1 WHERE id = ? RETURNING next_slot').get(id)?.['next_slot']) - 1;
  prepared(db, 'INSERT INTO sync_fields (sync_id, slot, source_field_id, field_id, how, goes_back, time_zone) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, slot, field.sourceId, field.copyId, field.how, Number(field.wantsBack), field.zone);
}
export function writeSettings(db: Database, { id, conditions, mayCreate, mayDelete, mayAddOptions }: Pick<Sync, 'id' | 'conditions' | 'mayCreate' | 'mayDelete' | 'mayAddOptions'>): void {
  prepared(db, 'UPDATE syncs SET conditions = ?, may_create = ?, may_delete = ?, may_add_options = ? WHERE id = ?')
    .run(conditions && JSON.stringify(conditions), Number(mayCreate), Number(mayDelete), Number(mayAddOptions), id);
}
export const writeHow = (db: Database, id: SyncId, slot: number, how: SyncHow): void => { prepared(db, 'UPDATE sync_fields SET how = ? WHERE sync_id = ? AND slot = ?').run(how, id, slot); };
export const writeWantsBack = (db: Database, id: SyncId, slot: number, wantsBack: boolean): void => { prepared(db, 'UPDATE sync_fields SET goes_back = ? WHERE sync_id = ? AND slot = ?').run(Number(wantsBack), id, slot); };
export const writeZone = (db: Database, id: SyncId, slot: number, zone: ZoneChoice): void => { prepared(db, 'UPDATE sync_fields SET time_zone = ? WHERE sync_id = ? AND slot = ?').run(zone, id, slot); };
export function writeOptions(db: Database, id: SyncId, slot: number, field: Field): void {
  if (field.type === 'singleSelect' || field.type === 'multiSelect') prepared(db, 'UPDATE sync_fields SET options = ? WHERE sync_id = ? AND slot = ?').run(JSON.stringify(field.options.options.map((option) => option.id)), id, slot);
}
/** The field in the copy is an ordinary one from now on. */
export const releaseField = (db: Database, id: SyncId, slot: number): void => { prepared(db, 'DELETE FROM sync_fields WHERE sync_id = ? AND slot = ?').run(id, slot); };
/** The copy stays as an ordinary table. */
export const removeSync = (db: Database, id: SyncId): void => { prepared(db, 'DELETE FROM syncs WHERE id = ?').run(id); };
/** null: it goes on, and compares all records first. A circle is counted anew from here, or it would never get past the changes that are waiting. */
export function writeState(db: Database, id: SyncId, reason: SyncReason | null): void {
  if (reason === null) {
    prepared(db, 'UPDATE syncs SET counts_from = ? WHERE id = ?').run(newestEvent(db), id);
    for (const sql of ['DELETE FROM sync_looks WHERE sync_id = ?', 'DELETE FROM sync_names_again WHERE sync_id = ?']) prepared(db, sql).run(id);
  }
  prepared(db, 'UPDATE syncs SET state = ?, reason = ?, compare_all = compare_all + ? WHERE id = ?').run(reason === null ? 'on' : 'paused', reason, reason === null ? 1 : 0, id);
}
/** What links lead to in a sync that rested had to wait on this side too. */
export function askLinked(db: Database, sync: Sync): void {
  for (const one of workingBeside(db, sync)) if (one.id !== sync.id && one.fields.some(({ how }) => how === 'link')) askComparison(db, one.id);
}
export const writeKeeper = (db: Database, id: SyncId, keeperId: Id<'user'>): void => { prepared(db, 'UPDATE syncs SET keeper_id = ? WHERE id = ?').run(keeperId, id); };

export const newestEvent = (db: Database): number => Number(prepared(db, 'SELECT coalesce(max(seq), 0) AS seq FROM events').get()?.['seq']);
export const writeSeen = (db: Database, id: SyncId, seq: number): void => { prepared(db, 'UPDATE syncs SET seen_seq = max(seen_seq, ?) WHERE id = ?').run(seq, id); };
export const writeNamesSeen = (db: Database, id: SyncId, seq: number): void => { prepared(db, 'UPDATE syncs SET names_seq = max(names_seq, ?) WHERE id = ?').run(seq, id); };
export const askComparison = (db: Database, id: SyncId): void => { prepared(db, 'UPDATE syncs SET compare_all = compare_all + 1 WHERE id = ?').run(id); };
/** Unless somebody asked again since `asked`. */
export const endComparison = (db: Database, id: SyncId, asked: number): void => { prepared(db, 'UPDATE syncs SET compare_all = 0 WHERE id = ? AND compare_all = ?').run(id, asked); };
export const writeBasis = (db: Database, id: SyncId, basis: string, days: string): void => { prepared(db, 'UPDATE syncs SET basis = ?, days = ? WHERE id = ?').run(basis, days, id); };
