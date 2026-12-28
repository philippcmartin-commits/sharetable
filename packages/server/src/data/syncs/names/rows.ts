import type { Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';

type RecordId = Id<'record'>;
type FieldId = Id<'field'>;
/** A link of the copy that follows the names in one of its synced fields. */
export interface NamesRule { /** The link. */ readonly fieldId: FieldId; /** The field with the names, in the copy too. */ readonly namesId: FieldId; readonly tableId: Id<'table'>; /** Missing records are made. */ readonly makes: boolean }
const COLUMNS = 'n.field_id, n.names_field_id, n.table_id, n.makes';
const ruleFrom = (row: Record<string, unknown>): NamesRule => ({ fieldId: row['field_id'] as FieldId, namesId: row['names_field_id'] as FieldId, tableId: row['table_id'] as Id<'table'>, makes: row['makes'] === 1 });
export const rulesOf = (db: Database, syncId: Id<'sync'>): NamesRule[] => prepared(db, `SELECT ${COLUMNS} FROM sync_names n WHERE n.sync_id = ? ORDER BY n.field_id`).all(syncId).map(ruleFrom);
/** Of all syncs into this base. */
export const rulesIn = (db: Database, baseId: Id<'base'>): NamesRule[] =>
  prepared(db, `SELECT ${COLUMNS} FROM sync_names n JOIN syncs s ON s.id = n.sync_id WHERE s.base_id = ? ORDER BY n.field_id`).all(baseId).map(ruleFrom);
export const insertRule = (db: Database, syncId: Id<'sync'>, { fieldId, namesId, tableId, makes }: NamesRule): void => {
  prepared(db, 'INSERT INTO sync_names (field_id, sync_id, names_field_id, table_id, makes) VALUES (?, ?, ?, ?, ?)').run(fieldId, syncId, namesId, tableId, Number(makes));
};
/** The link stays with all it has, as an ordinary one. */
export const removeRule = (db: Database, fieldId: FieldId): void => { prepared(db, 'DELETE FROM sync_names WHERE field_id = ?').run(fieldId); };

/** What a linked record of the source stands for here. See the migration for each column. */
interface Target { name: string; targetId: RecordId | null; made: boolean; closed: boolean; shared: boolean }
export function readTarget(db: Database, fieldId: FieldId, sourceId: RecordId): Target | null {
  const row = prepared(db, 'SELECT name, target_id, made, closed, shared FROM sync_names_targets WHERE field_id = ? AND source_id = ?').get(fieldId, sourceId);
  return row ? { name: String(row['name']), targetId: row['target_id'] as RecordId | null, made: row['made'] === 1, closed: row['closed'] === 1, shared: row['shared'] === 1 } : null;
}
export function saveTarget(db: Database, fieldId: FieldId, sourceId: RecordId, { name, targetId, made, closed, shared }: Target): void {
  prepared(db, `INSERT INTO sync_names_targets (field_id, source_id, name, target_id, made, closed, shared) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (field_id, source_id) DO UPDATE SET name = ?3, target_id = ?4, made = ?5, closed = ?6, shared = ?7`).run(fieldId, sourceId, name, targetId, Number(made), Number(closed), Number(shared));
}
/** Another record of the source that stands for the same one here, because both had this name. */
export const twinOf = (db: Database, fieldId: FieldId, sourceId: RecordId, { targetId, name }: Target): RecordId | null =>
  (prepared(db, 'SELECT source_id FROM sync_names_targets WHERE field_id = ? AND target_id = ? AND source_id <> ? AND name = ? ORDER BY source_id LIMIT 1').get(fieldId, targetId, sourceId, name)?.['source_id'] ?? null) as RecordId | null;

export interface NameLink { targetId: RecordId | null; mark: 'own' | 'before' | 'removed' | 'taken' }
export const readNameLinks = (db: Database, fieldId: FieldId, recordId: RecordId): Map<RecordId, NameLink> =>
  new Map(prepared(db, 'SELECT source_id, target_id, mark FROM sync_names_links WHERE field_id = ? AND record_id = ?').all(fieldId, recordId)
    .map((row) => [row['source_id'] as RecordId, { targetId: row['target_id'] as RecordId | null, mark: row['mark'] as NameLink['mark'] }]));
export function saveNameLink(db: Database, fieldId: FieldId, recordId: RecordId, sourceId: RecordId, { targetId, mark }: NameLink): void {
  prepared(db, 'INSERT INTO sync_names_links (field_id, record_id, source_id, target_id, mark) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (field_id, record_id, source_id) DO UPDATE SET target_id = ?4, mark = ?5')
    .run(fieldId, recordId, sourceId, targetId, mark);
}
export const removeNameLink = (db: Database, fieldId: FieldId, recordId: RecordId, sourceId: RecordId): void => {
  prepared(db, 'DELETE FROM sync_names_links WHERE field_id = ? AND record_id = ? AND source_id = ?').run(fieldId, recordId, sourceId);
};

/** Records of the copy whose names have to be looked for again in one link, after the place `at`: those with this name and no record, or those of a record there. */
export function waitingIn(db: Database, fieldId: FieldId, { name, targetId }: { name: string | null; targetId: RecordId | null }, at: { source: string; record: string }, most: number): { source: RecordId; record: RecordId }[] {
  const which = name === null ? 't.target_id = ?2' : 't.name = ?2 AND t.target_id IS NULL';
  return prepared(db, `SELECT l.source_id, l.record_id FROM sync_names_targets t JOIN sync_names_links l ON l.field_id = t.field_id AND l.source_id = t.source_id
    WHERE t.field_id = ?1 AND ${which} AND (l.source_id, l.record_id) > (?3, ?4) ORDER BY t.source_id, l.record_id LIMIT ?5`)
    .all(fieldId, name ?? targetId, at.source, at.record, most).map((row) => ({ source: row['source_id'] as RecordId, record: row['record_id'] as RecordId }));
}
