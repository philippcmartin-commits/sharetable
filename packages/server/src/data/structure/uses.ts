import { isId } from '@sharetable/shared';
import type { Id, Warnings } from '@sharetable/shared';
import { warningsAbout } from '../automations/uses.ts';
import { fieldWarnings } from '../dependencies/warnings.ts';
import { placeWarnings } from '../extensions/uses.ts';
import { prepared } from '../memory/statements.ts';
import { followWarnings, syncWarnings } from '../syncs/uses.ts';
import { fieldIn, missing, openTable } from './request.ts';
import type { Builder, StructureContext } from './request.ts';
import { openView } from './views.ts';

/** What stops working when this is deleted. For people who may delete it. */
export function readUses(context: StructureContext, builder: Builder, baseId: Id<'base'>, id: Id<'table'> | Id<'field'> | Id<'view'>): Warnings {
  const { db, store } = context;
  const schema = store.memory.schema(baseId);
  const gone = (ids: readonly string[], names: readonly string[], these: readonly (Id<'table'> | Id<'field'>)[] = []): Warnings =>
    ({ warnings: [...warningsAbout(db, builder, baseId, { ids, names }, 'deleted'), ...placeWarnings(db, builder, baseId, these), ...syncWarnings(db, builder.gate, these), ...followWarnings(db, builder.gate, baseId, these, 'deleted')] });
  if (isId('table', id)) {
    const { table } = openTable(context, builder, baseId, id, 'schema.manage');
    // Its links go too, and with them the fields at their other ends.
    const others = [...schema?.fields.values() ?? []].filter((field) => field.type === 'link' && field.options.tableId === id);
    const views = prepared(db, 'SELECT id FROM views WHERE table_id = ? AND deleted_at IS NULL').all(id).map((row) => String(row['id']));
    return gone([id, ...table.fields.map((field) => field.id), ...others.map((field) => field.id), ...views], [table.name, ...others.map((field) => field.name)], [id, ...others.map((field) => field.id)]);
  }
  if (isId('field', id)) {
    const field = schema?.fields.get(id);
    if (!schema || !field) throw missing();
    fieldIn(openTable(context, builder, baseId, field.tableId, 'schema.manage'), id);
    const other = field.type === 'link' && field.options.reverseFieldId ? schema.fields.get(field.options.reverseFieldId) : undefined;
    return { warnings: fieldWarnings(store, builder, schema, [id, ...(other ? [other.id] : [])], 'deleted') };
  }
  const tableId = prepared(db, 'SELECT table_id FROM views WHERE id = ? AND deleted_at IS NULL').get(id)?.['table_id'] as Id<'table'> | undefined;
  if (!tableId || !schema?.tables.has(tableId)) throw missing();
  const { view } = openView(context, builder, { baseId, tableId }, id);
  return gone([id], [view.name]);
}
