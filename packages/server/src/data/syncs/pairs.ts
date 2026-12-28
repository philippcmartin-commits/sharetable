import { createHash } from 'node:crypto';
import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

type RecordId = Id<'record'>;
/** By slot: how each field looked when both sides were equal the last time. An empty one is left out. */
export type Prints = Record<number, string>;
export interface Pair { readonly sourceId: RecordId; readonly copyId: RecordId; readonly prints: Prints; /** The sync took the record out of the copy. */ readonly gone: boolean }

/** 96 bits. Two different values with one print would only mean that a change waits for the next one of this field. */
export const printOf = (value: string): string => (value === '' ? '' : createHash('sha256').update(value).digest('base64url').slice(0, 16));

const pairFrom = (row: Row): Pair => ({ sourceId: row['source_id'] as RecordId, copyId: row['copy_id'] as RecordId, prints: JSON.parse(String(row['prints'])) as Prints, gone: row['gone'] === 1 });
export const pairOfSource = (db: Database, syncId: Id<'sync'>, id: RecordId): Pair | null => {
  const row = prepared(db, 'SELECT source_id, copy_id, prints, gone FROM sync_pairs WHERE sync_id = ? AND source_id = ?').get(syncId, id);
  return row ? pairFrom(row) : null;
};
export const pairOfCopy = (db: Database, syncId: Id<'sync'>, id: RecordId): Pair | null => {
  const row = prepared(db, 'SELECT source_id, copy_id, prints, gone FROM sync_pairs WHERE copy_id = ? AND sync_id = ?').get(id, syncId);
  return row ? pairFrom(row) : null;
};
export const pairedSources = (db: Database, syncId: Id<'sync'>): RecordId[] => prepared(db, 'SELECT source_id FROM sync_pairs WHERE sync_id = ?').all(syncId).map((row) => row['source_id'] as RecordId);
/** Copies of a sync, for one look at a whole table. */
export const pairedCopies = (db: Database, syncId: Id<'sync'>): Set<RecordId> => new Set(prepared(db, 'SELECT copy_id FROM sync_pairs WHERE sync_id = ?').all(syncId).map((row) => row['copy_id'] as RecordId));

export function savePair(db: Database, syncId: Id<'sync'>, { sourceId, copyId, prints, gone }: Pair): void {
  const filled = Object.fromEntries(Object.entries(prints).filter(([, print]) => print !== ''));
  prepared(db, `INSERT INTO sync_pairs (sync_id, source_id, copy_id, prints, gone) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (sync_id, source_id) DO UPDATE SET copy_id = ?3, prints = ?4, gone = ?5`).run(syncId, sourceId, copyId, JSON.stringify(filled), Number(gone));
}
export const removePair = (db: Database, syncId: Id<'sync'>, sourceId: RecordId): void => { prepared(db, 'DELETE FROM sync_pairs WHERE sync_id = ? AND source_id = ?').run(syncId, sourceId); };
