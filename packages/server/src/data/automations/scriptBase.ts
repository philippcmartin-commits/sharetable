import { AppError } from '@sharetable/shared';
import type { Id, ScriptStart, ScriptTable } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { TableSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { VIEW, viewFrom } from '../structure/storedViews.ts';

/** The base as a script sees it, from the moment it starts. `address`: where the server is reached. */
export function scriptBase(store: RecordStore, gate: Gate, baseId: Id<'base'>, address: string): ScriptStart['base'] {
  const schema = store.memory.schema(baseId);
  if (!schema) throw new AppError('notFound', 'The base of this automation is in the trash');
  const people = prepared(store.db, "SELECT id, name FROM users WHERE status = 'active' ORDER BY name COLLATE NOCASE, id").all()
    .map((row) => ({ id: row['id'] as Id<'user'>, name: String(row['name']) })).filter(({ id }) => gate.mayName(id, baseId));
  const name = String(prepared(store.db, 'SELECT name FROM bases WHERE id = ?').get(baseId)?.['name']);
  return { id: baseId, name, timeZone: schema.timeZone, tables: [...schema.tables.values()].map((table) => describe(store, table, `${address}/${baseId}/${table.id}`)), people };
}

function describe({ db }: RecordStore, table: TableSchema, url: string): ScriptTable {
  const description = String(prepared(db, 'SELECT description FROM tables WHERE id = ?').get(table.id)?.['description']);
  // Personal views belong to one person and forms show no records.
  const views = prepared(db, `${VIEW} WHERE table_id = ? AND deleted_at IS NULL AND owner_id IS NULL ORDER BY position, id`).all(table.id).map(viewFrom)
    .flatMap(({ id, name, config }) => (config && config.type !== 'form' ? [{ id, name, type: config.type, url: `${url}/${id}` }] : []));
  const fields = table.fields.map(({ id, name, description: about, type, options }) => ({ id, name, description: about, type, options }));
  const [first] = table.fields;
  const primaryFieldId = table.primaryFieldId ?? first?.id;
  if (!primaryFieldId) throw new Error(`Table ${table.id} has no field`);
  return { id: table.id, name: table.name, description, url, primaryFieldId, fields, views };
}
