import type { Destinations, Id } from '@toastable/shared';
import { prepared } from '../memory/statements.ts';
import { storedInterfaces } from '../pages/stored.ts';
import type { Builder, StructureContext } from './request.ts';

/** The same tables that `readBase` shows and the same interfaces as `listInterfaces`, of all bases at once. Nothing of them but the names. */
export function listDestinations({ db }: Pick<StructureContext, 'db'>, { gate, may }: Pick<Builder, 'gate' | 'may'>): Destinations {
  const open = prepared(db, 'SELECT b.id FROM bases b JOIN workspaces w ON w.id = b.workspace_id WHERE b.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY w.position, w.id, b.position, b.id').all();
  const bases = open.map((row) => {
    const id = row['id'] as Id<'base'>;
    const tables = prepared(db, 'SELECT id, name FROM tables WHERE base_id = ? AND deleted_at IS NULL ORDER BY position, id').all(id).map((table) => ({ id: table['id'] as Id<'table'>, name: String(table['name']) }));
    return {
      id, tables: tables.filter((table) => gate.table(table.id).permissions.size > 0),
      interfaces: storedInterfaces(db, id).filter((one) => may('record.read', { level: 'interface', id: one.id })).map((one) => ({ id: one.id, name: one.name })),
    };
  });
  return { bases: bases.filter(({ tables, interfaces }) => tables.length > 0 || interfaces.length > 0) };
}
