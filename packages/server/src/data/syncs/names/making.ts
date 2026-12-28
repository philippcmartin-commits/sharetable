import { AppError, phrase, SYNC_LIMITS, t } from '@sharetable/shared';
import type { Id, LinkedSyncNames, LinkSyncNames } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import type { Gate } from '../../gate.ts';
import type { BaseSchema } from '../../memory/schema.ts';
import type { RecordStore } from '../../records/store.ts';
import { createFieldIn } from '../../structure/fields.ts';
import { limitsOn } from '../../structure/reach.ts';
import { missing, needFreeName } from '../../structure/request.ts';
import { createTableIn } from '../../structure/tables.ts';
import { writeLog } from '../log.ts';
import { askComparison } from '../rows.ts';
import type { Sync } from '../rows.ts';
import { canName } from './follow.ts';
import { insertRule } from './rows.ts';

/** For names that are to get a record in this table. */
export function needNaming(db: Database, schema: BaseSchema, tableId: Id<'table'>): void {
  if (canName(db, schema.fields.get(schema.tables.get(tableId)?.primaryFieldId ?? '' as Id<'field'>))) return;
  throw new AppError('conflict', phrase('New records can only be made in a table whose first field is a text, and that is not a copy itself'), { path: ['makes'] });
}

/** Both the table and the link have a name. This says that it is about the table. */
function needFreeTable(db: Database, baseId: Id<'base'>, name: string): void {
  try { needFreeName(db, 'tables', baseId, name); } catch (error) { throw error instanceof AppError ? new AppError(error.code, error.said, { path: ['table'] }) : error; }
}
/** The link, with its table if that is new, and what it follows. All or nothing. Rights have been checked. */
export function linkNames(store: RecordStore, gate: Gate, sync: Sync, { namesFieldId, table, makes, name, withReverse }: LinkSyncNames): LinkedSyncNames {
  const { baseId, tableId } = sync.copy;
  const names = store.memory.schema(baseId)?.fields.get(namesFieldId);
  if (names?.tableId !== tableId || (gate.table(tableId).fields.get(namesFieldId) ?? 'hidden') === 'hidden') throw missing();
  if (!sync.fields.some(({ copyId, how }) => copyId === namesFieldId && how === 'names')) {
    throw new AppError('conflict', phrase('This field has no names of linked records that could be linked here'), { path: ['namesFieldId'] });
  }
  const known = 'id' in table ? table.id : null;
  if (known && sync.names.some((rule) => rule.namesId === namesFieldId && rule.tableId === known)) throw new AppError('conflict', phrase('There is a link already that follows these names to this table'), { path: ['table'] });
  if (sync.names.length >= SYNC_LIMITS.names) throw new AppError('conflict', phrase('In one sync, at most {names} links can follow names', { names: String(SYNC_LIMITS.names) }));
  return store.structure(baseId, (db, now) => {
    if ('name' in table) needFreeTable(db, baseId, table.name);
    const made = 'id' in table ? null : createTableIn(db, gate, baseId, { name: table.name, description: '', fields: [{ name: t('Name'), description: '', type: 'text', options: {}, default: null }] }, now);
    const target = known ?? made!.id;
    const input = { name, description: '', type: 'link' as const, options: { tableId: target, single: false, withReverse }, default: null };
    const { id: fieldId, warnings } = createFieldIn(db, gate, { baseId, tableId }, input, now, new Set(made?.fieldIds));
    insertRule(db, sync.id, { fieldId, namesId: namesFieldId, tableId: target, makes });
    askComparison(db, sync.id);
    writeLog(db, sync.id, now, [{ kind: 'changed', by: gate.userId }]);
    const limits = limitsOn(db, { fields: new Set([namesFieldId]), tables: new Set([tableId]) });
    return { value: { fieldId, tableId: target, warnings: [...warnings, ...(limits.fields || limits.tables ? [t('Some people cannot see all names in this field. Whoever can open the linked table sees them there.')] : [])] } };
  }, gate.userId);
}
