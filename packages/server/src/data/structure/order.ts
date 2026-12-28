import { isId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { missing, needPlace } from './request.ts';
import type { Builder, StructureContext } from './request.ts';
import { openView } from './views.ts';

type Movable = Id<'table'> | Id<'view'>;
const ROWS = {
  tables: { all: 'SELECT id FROM tables WHERE base_id = ? ORDER BY position, id', set: 'UPDATE tables SET position = ? WHERE id = ?' },
  fields: { all: 'SELECT id FROM fields WHERE table_id = ? ORDER BY position, id', set: 'UPDATE fields SET position = ? WHERE id = ?' },
  views: { all: 'SELECT id FROM views WHERE table_id = ? ORDER BY position, id', set: 'UPDATE views SET position = ? WHERE id = ?' },
  interfaces: { all: 'SELECT id FROM interfaces WHERE base_id = ? ORDER BY position, id', set: 'UPDATE interfaces SET position = ? WHERE id = ?' },
  pages: { all: 'SELECT id FROM pages WHERE interface_id = ? ORDER BY position, id', set: 'UPDATE pages SET position = ? WHERE id = ?' },
  automations: { all: 'SELECT id FROM automations WHERE base_id = ? ORDER BY position, id', set: 'UPDATE automations SET position = ? WHERE id = ?' },
  extensionPlaces: { all: 'SELECT id FROM extension_places WHERE base_id = ? ORDER BY position, id', set: 'UPDATE extension_places SET position = ? WHERE id = ?' },
} as const;

/** Counts all of them anew, with those in the trash and the personal views of others, so that everything else keeps its place. */
export function place(db: Database, kind: keyof typeof ROWS, inside: string, id: string, before: string | null): void {
  const others = prepared(db, ROWS[kind].all).all(inside).map((row) => String(row['id'])).filter((one) => one !== id);
  const at = before === null ? others.length : others.indexOf(before);
  if (at < 0) throw missing();
  others.splice(at, 0, id);
  others.forEach((one, index) => prepared(db, ROWS[kind].set).run(index + 1, one));
}
/** Right behind another one. */
export function placeAfter(db: Database, kind: keyof typeof ROWS, inside: string, id: string, other: string): void {
  const ids = prepared(db, ROWS[kind].all).all(inside).map((row) => String(row['id'])).filter((one) => one !== id);
  place(db, kind, inside, id, ids[ids.indexOf(other) + 1] ?? null);
}

/** Puts a table or a view in front of another one, or with null at the end. */
export function movePlace(context: StructureContext, builder: Builder, baseId: Id<'base'>, id: Movable, before: Movable | null): void {
  if (id === before) return;
  const schema = context.store.memory.schema(baseId);
  if (isId('table', id)) {
    needPlace(builder, 'schema.manage', { level: 'base', id: baseId });
    if (!schema?.tables.has(id) || (before !== null && !schema.tables.has(before as Id<'table'>))) throw missing();
    context.store.structure(baseId, (db) => { place(db, 'tables', baseId, id, before); return { value: undefined }; }, builder.gate.userId);
    return;
  }
  const tableId = String(prepared(context.db, 'SELECT table_id FROM views WHERE id = ? AND deleted_at IS NULL').get(id)?.['table_id'] ?? '');
  if (!isId('table', tableId) || !schema?.tables.has(tableId)) throw missing();
  openView(context, builder, { baseId, tableId }, id);
  // Not in front of a personal view of somebody else: nobody learns that it exists.
  const target = 'SELECT 1 FROM views WHERE id = ? AND table_id = ? AND deleted_at IS NULL AND (owner_id IS NULL OR owner_id = ?)';
  if (before !== null && !prepared(context.db, target).get(before, tableId, builder.gate.userId)) throw missing();
  inTransaction(context.db, () => { place(context.db, 'views', tableId, id, before); });
  context.store.viewsChanged(baseId);
}
