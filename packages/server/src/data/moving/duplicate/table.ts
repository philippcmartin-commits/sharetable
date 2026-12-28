import type { SQLOutputValue } from 'node:sqlite';
import { COMPUTED_TYPES, newId } from '@sharetable/shared';
import type { Field, Id, StoredCell } from '@sharetable/shared';
import { inTransaction, passingToDisk } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { recalculateInSlices } from '../../calculation/slices.ts';
import type { LinkField, TableSchema } from '../../memory/schema.ts';
import { linkFieldsOf } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import type { RecordStore } from '../../records/store.ts';
import { insertField, writeField } from '../../structure/fields.ts';
import { placeAfter } from '../../structure/order.ts';
import { freeName, missing } from '../../structure/request.ts';
import type { Made } from '../rows.ts';
import { StillBase } from '../pack/still.ts';
import { Renewal } from '../parcel/renew.ts';
import { MoveEnded } from '../progress.ts';
import type { Progress } from '../progress.ts';
import { removeArriving } from '../unpack/remove.ts';
import { CopiedFiles } from './files.ts';
import type { FileParts } from './files.ts';
import { copyLinks } from './links.ts';
import { copiedDefault, copyRecords } from './records.ts';
import { copyFieldRules, copyTableRights, knowCopiedRecords } from './rights.ts';
import type { TablePlace } from './rights.ts';

export interface TableRequest {
  baseId: Id<'base'>; tableId: Id<'table'>; userId: Id<'user'>; /** Of the copy. A number follows if it is taken by then. */ name: string; withRecords: boolean;
  /** Throws if the person may not copy the table (any more). Asked again in the last transaction. */ need(): void;
}
interface Parts extends FileParts { store: RecordStore }
interface Copy { id: Id<'table'>; table: TableSchema; renewal: Renewal; /** By the old ID. */ fields: ReadonlyMap<string, Field> }

/**
 * Copies a table inside its base, as it is at one moment. Until the last transaction the copy is in a base of its own that is arriving, so nobody sees it, and
 * whatever goes wrong, `removeArriving` takes it away, after a crash too. The last transaction moves the table over with everything that decides who may see it.
 */
export async function duplicateTable(parts: Parts, request: TableRequest, progress: Progress, ready: (made: Made) => void): Promise<Id<'table'>> {
  const { db, files, store } = parts;
  progress.begin('tables');
  const still = StillBase.open(db, request.baseId);
  const table = still?.schema.tables.get(request.tableId);
  const place = newId('base');
  try {
    if (!still || !table) throw missing();
    const copy = begin(db, request, still, table, place, new Date(store.nowMs).toISOString());
    if (request.withRecords) {
      const total = Number(prepared(still.db, 'SELECT count(*) AS n FROM records WHERE table_id = ? AND deleted_at IS NULL').get(table.id)?.['n']);
      progress.begin('records', total);
      await copyRecords({ db, still, table, to: copy.id, fields: copy.fields, renewal: copy.renewal, files: new CopiedFiles(parts, still.db), progress });
      progress.begin('links');
      for (const link of linkFieldsOf(table)) await copyRows(db, still.db, copy, link, progress);
    }
    await passingToDisk(db);
    progress.begin('views');
    open(store, request, copy, still.db, place, ready);
    return copy.id;
  } catch (error) {
    await removeArriving(db, files, place);
    await passingToDisk(db);
    throw error;
  } finally { still?.close(); }
}

/** The table and its fields, not yet in their base. */
function begin(db: Database, { baseId, name, userId }: TableRequest, still: StillBase, table: TableSchema, place: Id<'base'>, now: string): Copy {
  const renewal = new Renewal();
  const id = renewal.know('table', table.id);
  for (const field of table.fields) {
    renewal.know('field', field.id);
    if (field.type === 'singleSelect' || field.type === 'multiSelect') for (const option of field.options.options) renewal.know('option', option.id);
  }
  for (const { id: view } of viewsOf(still.db, table.id, userId)) renewal.know('view', view);
  const fields = new Map(table.fields.map((field) => [field.id as string, copyOf(field, table.id, renewal)]));
  const old = prepared(still.db, 'SELECT description, primary_field_id FROM tables WHERE id = ?').get(table.id);
  inTransaction(db, () => {
    prepared(db, `INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at, deleted_at, arriving) SELECT ?1, workspace_id, ?2, time_zone, 0, ?3, ?3, 1 FROM bases WHERE id = ?4`).run(place, name, now, baseId);
    prepared(db, 'INSERT INTO tables (id, base_id, name, description, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(id, place, name, String(old?.['description'] ?? ''), old?.['primary_field_id'] ? renewal.id('field', old['primary_field_id'] as Id<'field'>) : null, now);
    for (const field of table.fields) { const mine = fields.get(field.id); if (mine) insertField(db, mine, now, copiedDefault(still.schema, field, renewal)); }
  });
  return { id, table, renewal, fields };
}
/** The whole definition with new IDs. A link to another table owns its rows, and gets its other side at the end. A button does nothing: its automation is for the original. */
function copyOf(field: Field, tableId: Id<'table'>, renewal: Renewal): Field {
  const copy = { ...renewal.inside(field), name: field.name, description: field.description };
  if (copy.type === 'button') return { ...copy, options: { ...copy.options, automationId: null } };
  if (field.type !== 'link' || copy.type !== 'link' || field.options.tableId === tableId) return copy;
  return { ...copy, options: { ...copy.options, side: 'from', reverseFieldId: null } };
}
/** Shared ones and those of the person. Nobody learns that others have some. */
const viewsOf = (db: Database, tableId: Id<'table'>, userId: Id<'user'>) =>
  prepared(db, `SELECT id, name, type, config, owner_id, locked, position FROM views
    WHERE table_id = ? AND deleted_at IS NULL AND (owner_id IS NULL OR owner_id = ?)`).all(tableId, userId).map((row) => ({ ...row, id: row['id'] as Id<'view'> }) as { id: Id<'view'> } & Record<string, SQLOutputValue>);

async function copyRows(db: Database, still: Database, { table, fields, renewal }: Copy, link: LinkField, progress: Progress): Promise<void> {
  const isWithin = link.options.tableId === table.id;
  const to = fields.get(link.id);
  // Both sides of a link inside the table have the same rows.
  if (!to || (isWithin && link.options.side === 'to')) return;
  const renew = (id: Id<'record'>): Id<'record'> => renewal.id('record', id);
  await copyLinks(db, still, { from: link, to: to.id, mine: renew, theirs: isWithin ? renew : (id) => id }, progress);
}

/** All or nothing: from here on the copy is in the base, with the rules and roles that the original has now. */
function open(store: RecordStore, request: TableRequest, copy: Copy, still: Database, place: Id<'base'>, ready: (made: Made) => void): void {
  const { baseId, tableId, userId, need } = request;
  const { id, table, renewal, fields } = copy;
  store.structure(baseId, (db, now) => {
    need();
    const isThere = prepared(db, 'SELECT 1 FROM fields WHERE id = ?');
    // Rules of a field that is gone for good are gone too, so nobody could say any more who may see its copy.
    if (!store.memory.schema(baseId)?.tables.has(tableId) || !table.fields.every((field) => isThere.get(field.id))) throw new MoveEnded('changed');
    const name = freeName(db, 'tables', baseId, request.name);
    prepared(db, 'UPDATE tables SET base_id = ?, name = ?, unsettled = ? WHERE id = ?')
      .run(baseId, name, Number(request.withRecords && table.fields.some((field) => COMPUTED_TYPES.has(field.type))), id);
    placeAfter(db, 'tables', baseId, id, tableId);
    const [renewed, arrived] = [new Map(table.fields.map((field) => [field.id, renewal.id('field', field.id)])), new Map<Id<'field'>, Map<Id<'record'>, StoredCell>>()];
    for (const field of fields.values()) {
      knowCopiedRecords(db, renewal, id, field.options);
      const options = renewal.inside(field.options);
      if (field.type !== 'link' && JSON.stringify(options) !== JSON.stringify(field.options)) writeField(db, { ...field, options } as Field);
    }
    for (const link of linkFieldsOf(table)) {
      const mine = fields.get(link.id);
      if (mine?.type !== 'link' || link.options.tableId === tableId) continue;
      if (!store.memory.schema(baseId)?.tables.has(link.options.tableId)) throw new MoveEnded('changed');
      const reverse = addOtherSide(db, { baseId, old: link, copy: mine, name, now });
      if (reverse && link.options.reverseFieldId) { renewed.set(link.options.reverseFieldId, reverse); arrived.set(reverse, new Map()); }
    }
    for (const field of fields.values()) arrived.set(field.id, new Map());
    for (const view of viewsOf(still, tableId, userId)) {
      const config = JSON.parse(String(view['config'])) as unknown;
      knowCopiedRecords(db, renewal, id, config);
      prepared(db, 'INSERT INTO views (id, table_id, name, type, config, owner_id, locked, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(renewal.id('view', view.id), id, String(view['name']), String(view['type']), JSON.stringify(renewal.inside(config)), view['owner_id'] as string | null, Number(view['locked']), Number(view['position']), now);
    }
    copyFieldRules(db, renewed, [tableId, ...linkFieldsOf(table).map((link) => link.options.tableId)]);
    copyTableRights(db, { from: tableId, to: id, renewal, by: userId, now });
    prepared(db, 'DELETE FROM bases WHERE id = ? AND arriving = 1').run(place);
    ready({ baseId, tableId: id, name });
    return { value: undefined, arrived };
  }, userId);
}

/** The field for a copied link in the other table, if the original has one there. It has the links already, because both read the same rows. */
export function addOtherSide(db: Database, { baseId, old, copy, name, now }: { baseId: Id<'base'>; old: LinkField; copy: LinkField; /** Of the new field, if it is free. */ name: string; now: string }): Id<'field'> | null {
  if (old.options.reverseFieldId === null) return null;
  const { tableId: other } = old.options;
  const before = prepared(db, 'SELECT f.options FROM fields f JOIN tables t ON t.id = f.table_id WHERE f.id = ? AND t.base_id = ?').get(old.options.reverseFieldId, baseId);
  if (!before) throw new MoveEnded('changed');
  const { single } = JSON.parse(String(before['options'])) as LinkField['options'];
  const reverse: LinkField = { id: newId('field'), tableId: other, name: freeName(db, 'fields', other, name), description: '', type: 'link', options: { tableId: copy.tableId, reverseFieldId: copy.id, side: 'to', single } };
  insertField(db, reverse, now);
  writeField(db, { ...copy, options: { ...copy.options, reverseFieldId: reverse.id } });
  return reverse.id;
}

export const unsettledTables = (db: Database): TablePlace[] =>
  prepared(db, 'SELECT id, base_id FROM tables WHERE unsettled = 1').all().map((row) => ({ baseId: row['base_id'] as Id<'base'>, tableId: row['id'] as Id<'table'> }));
/** While the copy was made, records in other tables and the day may have changed. Now that everything reaches it as usual, one round over its results is enough. */
export async function settleResults(store: RecordStore, { baseId, tableId }: TablePlace, onSlice: () => void): Promise<void> {
  const fields = store.memory.schema(baseId)?.tables.get(tableId)?.fields ?? [];
  await recalculateInSlices(store, baseId, new Map([[tableId, fields.filter((field) => COMPUTED_TYPES.has(field.type)).map(({ id }) => id)]]), onSlice);
  inTransaction(store.db, () => { prepared(store.db, 'UPDATE tables SET unsettled = 0 WHERE id = ?').run(tableId); });
}
