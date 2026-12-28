import type { CreatedTable, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** The table that this transaction has just made, by its name, which only one table of a base has. For whoever asks a second time because the first answer got lost. */
export function madeTable(db: Database, baseId: Id<'base'>, name: string): CreatedTable {
  const id = prepared(db, 'SELECT id FROM tables WHERE base_id = ? AND name = ? AND deleted_at IS NULL').get(baseId, name)?.['id'] as Id<'table'>;
  const [view] = prepared(db, 'SELECT id FROM views WHERE table_id = ? AND deleted_at IS NULL').all(id);
  return {
    id, viewId: view?.['id'] as Id<'view'>, warnings: [],
    fieldIds: prepared(db, 'SELECT id FROM fields WHERE table_id = ? AND deleted_at IS NULL ORDER BY position').all(id).map((row) => row['id'] as Id<'field'>),
  };
}
