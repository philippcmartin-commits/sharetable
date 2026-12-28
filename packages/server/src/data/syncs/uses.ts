import { fieldsInFilter, isId, phrase, t } from '@sharetable/shared';
import type { Id, Said, SyncHow } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { rulesIn } from './names/rows.ts';
import { placeFor } from './places.ts';
import { readSync } from './rows.ts';
import type { End, Side, Sync } from './rows.ts';

/**
 * One way in which a sync uses a table or a field. Only IDs, and nobody's rights are asked: whoever shows it has to leave out what the person can't open.
 * `table`: the whole table is its source or its copy. `field`: goes along. `link`: goes along, and the sync follows it, as links or for the names of the records.
 * `condition`: decides which records go along. `linkedName`: a field of another table, whose value goes along as the name of linked records.
 */
export interface SyncUse {
  syncId: Id<'sync'>; kind: 'table' | 'field' | 'link' | 'condition' | 'linkedName';
  /** On which side of the sync the asked table or field is. */ side: Side;
  tableId: Id<'table'>; /** null for `table`. */ fieldId: Id<'field'> | null;
  /** The table on the other side, which can be in the trash or gone, and the field there that belongs to this one. For a field of a copy that is where it comes from. */
  other: End & { fieldId: Id<'field'> | null };
  /** null where no value goes along in it. */ how: SyncHow | null; /** Whether changes in the copy go to the source. */ goesBack: boolean;
}

/** Every use of this field, or of this table and all its fields, in the syncs that take from it and in the one that fills it. The oldest sync first. */
export function syncUsesOf(db: Database, id: Id<'table'> | Id<'field'>): SyncUse[] {
  const tableId = isId('table', id) ? id : prepared(db, 'SELECT table_id FROM fields WHERE id = ?').get(id)?.['table_id'] as Id<'table'> | undefined;
  if (!tableId) return [];
  const isAsked = (fieldId: Id<'field'>): boolean => id === tableId || fieldId === id;
  const rows = prepared(db, 'SELECT id FROM syncs WHERE source_table_id = ?1 OR table_id = ?1 ORDER BY seq').all(tableId);
  const own = rows.flatMap((row) => { const sync = readSync(db, row['id'] as Id<'sync'>); return sync ? [sync] : []; }).flatMap((sync) => usesIn(sync, tableId, id === tableId).filter((use) => use.fieldId === null || isAsked(use.fieldId)));
  return [...own, ...namesFrom(db, tableId, isAsked)];
}
function usesIn(sync: Sync, tableId: Id<'table'>, isWhole: boolean): SyncUse[] {
  const side: Side = sync.source.tableId === tableId ? 'source' : 'copy';
  const other = side === 'source' ? sync.copy : sync.source;
  const base = { syncId: sync.id, side, tableId };
  const none = { other: { ...other, fieldId: null }, how: null, goesBack: false };
  return [
    ...(isWhole ? [{ ...base, kind: 'table' as const, fieldId: null, ...none }] : []),
    ...sync.fields.map(({ sourceId, copyId, how, goesBack }): SyncUse => {
      const [fieldId, there] = side === 'source' ? [sourceId, copyId] : [copyId, sourceId];
      return { ...base, kind: how === 'link' || how === 'names' ? 'link' : 'field', fieldId, other: { ...other, fieldId: there }, how, goesBack };
    }),
    ...(side === 'source' && sync.conditions ? [...fieldsInFilter(sync.conditions)].map((fieldId): SyncUse => ({ ...base, kind: 'condition', fieldId, ...none })) : []),
  ];
}
/** The table names the records that a link of another table takes along as text. */
function namesFrom(db: Database, tableId: Id<'table'>, isAsked: (id: Id<'field'>) => boolean): SyncUse[] {
  return prepared(db, `SELECT s.id, s.base_id, s.table_id, sf.field_id, t.primary_field_id FROM sync_fields sf JOIN syncs s ON s.id = sf.sync_id JOIN fields f ON f.id = sf.source_field_id
    JOIN tables t ON t.id = json_extract(f.options, '$.tableId') WHERE sf.how = 'names' AND f.type = 'link' AND t.id = ? AND t.primary_field_id IS NOT NULL ORDER BY s.seq, sf.slot`).all(tableId)
    .filter((row) => isAsked(row['primary_field_id'] as Id<'field'>)).map((row) => ({
      syncId: row['id'] as Id<'sync'>, kind: 'linkedName', side: 'source', tableId, fieldId: row['primary_field_id'] as Id<'field'>,
      other: { baseId: row['base_id'] as Id<'base'>, tableId: row['table_id'] as Id<'table'>, fieldId: row['field_id'] as Id<'field'> }, how: 'names', goesBack: false,
    }));
}

function aboutSource(kind: SyncUse['kind'], place: Said): string {
  if (kind === 'condition') return t('A sync to {place} decides by it which records go along. The sync pauses.', { place });
  if (kind === 'linkedName') return t('A sync to {place} takes it along as the name of linked records.', { place });
  return t('A sync to {place} takes it along. The field there becomes an ordinary one and keeps its values.', { place });
}
/** For whoever is about to delete it. The other side only by its name if they can open it. `ids`: the table or the field, and links of other tables that go with it. `told`: no other syncs. */
export function syncWarnings(db: Database, gate: Gate, ids: readonly (Id<'table'> | Id<'field'>)[], told?: ReadonlySet<Id<'sync'>>): string[] {
  const all = ids.flatMap((id) => syncUsesOf(db, id)).filter(({ syncId }) => told?.has(syncId) ?? true);
  const whole = all.filter(({ kind }) => kind === 'table');
  const nameOf = ({ other }: SyncUse): Said => { const place = placeFor(db, gate, other); return place ? phrase('“{table}” in “{base}”', { table: place.tableName, base: place.baseName }) : phrase('a table in another base', {}); };
  const said = [
    ...whole.map((use) => (use.side === 'source'
      ? t('A sync copies this table to {place}. The sync pauses, and the copy keeps its records.', { place: nameOf(use) })
      : t('A sync fills this table from {place}. The sync stops as long as the table is in the trash.', { place: nameOf(use) }))),
    // What is said of the whole table holds for its fields.
    ...all.filter((use) => use.kind !== 'table' && !whole.some(({ syncId }) => syncId === use.syncId))
      .map((use) => (use.side === 'source' ? aboutSource(use.kind, nameOf(use)) : t('A sync fills this field from {place}. Take it out of the sync before you delete it.', { place: nameOf(use) }))),
  ];
  return [...new Set(said)];
}

/**
 * The same for links that follow names of a sync (`names`), whose tables and fields are all in this base: the table they lead to, its first field, by which records are
 * found, and the link itself. `changed`: another type, or another table.
 */
export function followWarnings(db: Database, gate: Gate, baseId: Id<'base'>, ids: readonly (Id<'table'> | Id<'field'>)[], change: 'deleted' | 'changed'): string[] {
  const asked = new Set<string>(ids);
  return [...new Set(rulesIn(db, baseId).flatMap(({ fieldId, tableId }): string[] => {
    const from = prepared(db, 'SELECT table_id FROM fields WHERE id = ?').get(fieldId)?.['table_id'] as Id<'table'>;
    const place = placeFor(db, gate, { baseId, tableId: from });
    if (asked.has(tableId)) {
      return [place ? t('A sync links names in “{table}” to the records of this table. It does no more of that as long as this table is in the trash.', { table: place.tableName })
        : t('A sync links names from another base to the records of this table. It does no more of that as long as this table is in the trash.')];
    }
    if (asked.has(fieldId)) {
      return [change === 'deleted' ? t('In this link, a sync follows names from another base. It does no more of that as long as the link is in the trash.')
        : t('In this link, a sync follows names from another base. With another type or another table it stops for good, and the links stay as they are.')];
    }
    const first = prepared(db, 'SELECT primary_field_id FROM tables WHERE id = ?').get(tableId)?.['primary_field_id'];
    return change === 'changed' && asked.has(String(first)) ? [t('A sync finds the records of this table by this field, to link names from another base to them. Check afterwards whether it still finds them.')] : [];
  }))];
}
