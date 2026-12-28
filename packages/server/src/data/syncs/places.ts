import type { Id, SyncNames, SyncPlace, SyncedTable } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { syncInto } from './rows.ts';
import type { End, Sync } from './rows.ts';

/** null: this person can't open the table, or it is in the trash. They must not learn which. */
export function placeFor(db: Database, gate: Gate, { baseId, tableId }: End): SyncPlace | null {
  if (gate.table(tableId).permissions.size === 0) return null;
  const row = prepared(db, 'SELECT t.name, b.name AS base_name FROM tables t JOIN bases b ON b.id = t.base_id WHERE t.id = ? AND t.deleted_at IS NULL AND b.deleted_at IS NULL').get(tableId);
  return row ? { baseId, baseName: String(row['base_name']), tableId, tableName: String(row['name']) } : null;
}
export const namesSeen = ({ names }: Pick<Sync, 'names'>, seen: (id: Id<'field'>) => boolean): SyncNames[] =>
  names.filter(({ fieldId, namesId }) => seen(fieldId) && seen(namesId)).map(({ fieldId, namesId, makes }) => ({ fieldId, namesFieldId: namesId, makes }));
/** For the description of a table. undefined: it is no copy. */
export function syncedTable(db: Database, gate: Gate, tableId: Id<'table'>, seen: (id: Id<'field'>) => boolean): SyncedTable | undefined {
  const sync = syncInto(db, tableId);
  if (!sync) return undefined;
  const { id, reason, source, fields, mayCreate, mayDelete, mayAddOptions } = sync;
  return {
    id, state: reason === null ? 'on' : 'paused', from: placeFor(db, gate, source),
    fields: fields.filter(({ copyId }) => seen(copyId)).map(({ copyId, goesBack, how }) => ({ fieldId: copyId, goesBack, ...(how === 'names' ? { isNames: true as const } : {}) })), mayCreate, mayDelete, mayAddOptions,
    names: namesSeen(sync, seen),
  };
}
