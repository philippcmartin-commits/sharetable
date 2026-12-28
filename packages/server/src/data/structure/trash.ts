import { isId } from '@sharetable/shared';
import type { Id, RestoreAnswer, StoredRecord, TrashItem } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { trashedAutomation } from '../automations/stored.ts';
import { automationsUsing } from '../automations/uses.ts';
import { restoreExtensionPlace, trashedPlaces } from '../extensions/places.ts';
import { closeLinks } from '../forms/linkRows.ts';
import { sideOf } from '../memory/linkRows.ts';
import { nameOf } from '../memory/names.ts';
import type { BaseSchema, LinkField, TableSchema } from '../memory/schema.ts';
import { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Named } from '../opening.ts';
import { restoreInterface, restorePage, trashedPages } from '../pages/trash.ts';
import { refuseReadOnly } from '../records/request.ts';
import { Sight } from '../records/sight.ts';
import { readTrashed } from '../records/trash.ts';
import { unknownRecord } from '../records/update.ts';
import { restoreRecords } from '../records/write.ts';
import { linkWarnings } from '../viewLinks/warnings.ts';
import { needRestorable } from './above.ts';
import { opensBase } from './describe.ts';
import { freshSchema } from './fields.ts';
import { needRuleRights } from './reach.ts';
import { freeName, missing } from './request.ts';
import type { Builder, StructureContext } from './request.ts';
import { seesView, VIEW, viewFrom } from './storedViews.ts';

/** Newest first, at most this many of each kind. */
export const TRASH_LIST = 200;
/** Someone with a record rule may see few of the deleted records. So many are looked at per table to fill their list. */
const TRASH_LOOK = 10_000;
/**
 * Fields are only listed for people who could change them. If any rule speaks about a field, that needs someone who manages access.
 * A link whose other table is in the trash is not listed, because it comes back with that table.
 */
const FIELDS = `SELECT f.id, f.table_id, f.name, f.type, f.options, f.deleted_at, EXISTS (SELECT 1 FROM field_rules r WHERE r.field_id = f.id AND r.access <> 'editable') AS ruled
  FROM fields f JOIN tables t ON t.id = f.table_id WHERE t.base_id = ? AND t.deleted_at IS NULL AND f.deleted_at IS NOT NULL AND f.arriving = 0
  AND (f.type <> 'link' OR EXISTS (SELECT 1 FROM tables o WHERE o.id = json_extract(f.options, '$.tableId') AND o.deleted_at IS NULL))`;
const mayTouchField = ({ gate }: Builder, row: Record<string, unknown>): boolean => {
  const { permissions } = gate.table(row['table_id'] as Id<'table'>);
  return permissions.has('schema.manage') && permissions.has('record.read') && (row['ruled'] === 0 || permissions.has('access.manage'));
};

/** What the person could restore. Nobody learns here that a base exists which they can't open. */
export function listTrash(context: StructureContext, builder: Builder, baseId: Id<'base'>): TrashItem[] {
  const { db, store } = context;
  const { gate } = builder;
  const schema = store.memory.schema(baseId);
  if (!schema) throw missing();
  const item = (kind: TrashItem['kind'], row: Record<string, unknown>, tableId: unknown): TrashItem =>
    ({ id: String(row['id']), kind, name: String(row['name'] ?? ''), tableId: tableId as Id<'table'> | null, deletedAt: String(row['deleted_at']) });
  const tables = prepared(db, 'SELECT id, name, deleted_at FROM tables WHERE base_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC').all(baseId)
    .filter((row) => builder.mayInTrash('schema.manage', { level: 'table', id: row['id'] as Id<'table'> })).map((row) => item('table', row, row['id']));
  // The other end of a link comes back with it, so only one of the two is listed.
  const fields = prepared(db, `${FIELDS} ORDER BY f.deleted_at DESC, f.id`).all(baseId).filter((row) => mayTouchField(builder, row))
    .filter((row) => row['type'] !== 'link' || (JSON.parse(String(row['options'])) as { side: string }).side === 'from').map((row) => item('field', row, row['table_id']));
  const views = [...schema.tables.keys()].filter((id) => gate.table(id).permissions.has('view.personal')).flatMap((tableId) =>
    prepared(db, `${VIEW} WHERE table_id = ? AND deleted_at IS NOT NULL`).all(tableId)
      .filter((row) => { const view = viewFrom(row); return view.ownerId === null ? gate.table(tableId).permissions.has('view.manage') : seesView(builder, view); }).map((row) => item('view', row, tableId)));
  const records = [...schema.tables.values()].filter((table) => gate.table(table.id).permissions.has('record.delete')).flatMap((table) => trashedRecords(context, builder, baseId, table));
  const automations = !builder.may('automation.edit', { level: 'base', id: baseId }) ? []
    : prepared(db, 'SELECT id, name, deleted_at FROM automations WHERE base_id = ? AND deleted_at IS NOT NULL').all(baseId).map((row) => item('automation', row, null));
  const places = builder.may('schema.manage', { level: 'base', id: baseId }) ? trashedPlaces(db, baseId) : [];
  const lists = [tables, fields, views, records, automations, ...trashedPages(db, builder, baseId), places];
  // Someone whose only table is in the trash may still get it back.
  if (lists.every((list) => list.length === 0) && !opensBase(context, builder, baseId)) throw missing();
  return lists.flatMap((list) => list.sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1)).slice(0, TRASH_LIST)).sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1));
}

function trashedRecords({ db, store, clock }: StructureContext, { gate }: Builder, baseId: Id<'base'>, table: TableSchema): TrashItem[] {
  const rows = prepared(db, 'SELECT id, deleted_at FROM records WHERE table_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT ?').all(table.id, TRASH_LOOK);
  const hold = rows.length > 0 ? store.memory.hold(baseId) : null;
  if (!hold) return [];
  try {
    const stage = new Stage(db, hold, clock());
    const sight = new Sight(stage, gate);
    const named = table.primaryFieldId !== null && sight.field(table.id, table.primaryFieldId) !== 'hidden';
    const items: TrashItem[] = [];
    for (let start = 0; start < rows.length && items.length < TRASH_LIST; start += TRASH_LIST) {
      const part = rows.slice(start, start + TRASH_LIST);
      const found = readTrashed(stage, table, part.map((row) => row['id'] as Id<'record'>));
      for (const row of part) {
        const record: StoredRecord | undefined = found.get(row['id'] as Id<'record'>);
        if (record && sight.row(record)) items.push({ id: record.id, kind: 'record', name: named ? nameOf(stage, record) : '', tableId: table.id, deletedAt: String(row['deleted_at']) });
      }
    }
    return items;
  } finally { hold.release(); }
}

/** Needs the permission that deleting needed. Several at once: records of one table, all or none. `open`: tables that people from outside may see whole, see `Opening`. */
export function restore(context: StructureContext, builder: Builder, baseId: Id<'base'>, what: string | readonly Id<'record'>[], open: readonly Id<'table'>[] = []): RestoreAnswer {
  refuseReadOnly(builder.gate);
  if (!context.store.memory.schema(baseId)) throw missing();
  if (typeof what !== 'string') return restoreFrom(context, builder, baseId, what);
  const id = what;
  const named: Named = { actor: builder.gate.actor, open };
  if (isId('record', id)) return restoreFrom(context, builder, baseId, [id]);
  if (isId('table', id)) return restoreTable(context, builder, baseId, id, named);
  if (isId('field', id)) return restoreField(context, builder, baseId, id, named);
  if (isId('view', id)) return restoreView(context, builder, baseId, id);
  if (isId('automation', id)) return restoreAutomation(context, builder, baseId, id);
  if (isId('interface', id)) return restoreInterface({ store: context.store, baseId, builder, named }, id);
  if (isId('page', id)) return restorePage({ store: context.store, baseId, builder, named }, id);
  if (isId('extensionPlace', id) && builder.may('schema.manage', { level: 'base', id: baseId })) return restorePlaceIn(context, baseId, id);
  throw missing();
}
function restorePlaceIn({ db, store }: StructureContext, baseId: Id<'base'>, id: Id<'extensionPlace'>): RestoreAnswer {
  const answer = restoreExtensionPlace(db, baseId, id);
  store.viewsChanged(baseId);
  return answer;
}
function restoreFrom({ db, store }: StructureContext, { gate }: Builder, baseId: Id<'base'>, ids: readonly Id<'record'>[]): RestoreAnswer {
  // The first one that is still there says which table. Records of another one are not found in it.
  const found = ids.map((id) => prepared(db, 'SELECT r.table_id FROM records r JOIN tables t ON t.id = r.table_id WHERE r.id = ? AND t.base_id = ? AND r.deleted_at IS NOT NULL').get(id, baseId)?.['table_id'] as Id<'table'> | undefined);
  const tableId = found.find((one) => one !== undefined && gate.table(one).permissions.size > 0);
  if (!tableId) throw ids.length === 1 ? missing() : unknownRecord(['ids', 0]);
  return { name: '', emptiedLinks: restoreRecords(store, gate, { tableId, ids }).emptiedLinks, warnings: [] };
}

const LINKS_OF_TABLE = `SELECT f.id, f.table_id, f.name, o.deleted_at AS waits FROM fields f
  JOIN tables o ON o.id = CASE f.table_id WHEN ?1 THEN json_extract(f.options, '$.tableId') ELSE f.table_id END
  WHERE f.type = 'link' AND f.deleted_at = ?2 AND f.arriving = 0 AND (f.table_id = ?1 OR json_extract(f.options, '$.tableId') = ?1)`;
function bringBack(db: Database, field: Record<string, unknown>): string {
  const name = freeName(db, 'fields', String(field['table_id']), String(field['name']));
  prepared(db, 'UPDATE fields SET deleted_at = NULL, name = ? WHERE id = ?').run(name, String(field['id']));
  return name;
}

/** What people with a link to a page don't see any more once `schema` is there. */
function linksThen(store: StructureContext['store'], builder: Builder, schema: BaseSchema): string[] {
  const before = store.memory.schema(schema.id);
  return before ? linkWarnings(store, builder, before, schema, 'back').leftOut : [];
}
function restoreTable({ db: outside, store }: StructureContext, builder: Builder, baseId: Id<'base'>, id: Id<'table'>, named: Named): RestoreAnswer {
  const { gate, mayInTrash } = builder;
  const row = prepared(outside, 'SELECT name, deleted_at FROM tables WHERE id = ? AND base_id = ? AND deleted_at IS NOT NULL').get(id, baseId);
  if (!row || !mayInTrash('schema.manage', { level: 'table', id })) throw missing();
  return store.structure(baseId, (db) => {
    const name = freeName(db, 'tables', baseId, String(row['name']), id);
    prepared(db, 'UPDATE tables SET deleted_at = NULL, name = ? WHERE id = ?').run(name, id);
    // The links that left with it. If the table at the other end is in the trash by now, they wait for that one.
    const links = new Set<Id<'field'>>();
    for (const link of prepared(db, LINKS_OF_TABLE).all(id, row['deleted_at'] as string)) {
      if (link['waits'] === null) { bringBack(db, link); links.add(link['id'] as Id<'field'>); }
      else prepared(db, 'UPDATE fields SET deleted_at = ? WHERE id = ?').run(link['waits'] as string, link['id'] as string);
    }
    if (!mayInTrash('form.publishLink', { level: 'table', id })) closeLinks(db, id);
    const schema = freshSchema(db, baseId);
    const own = schema.tables.get(id)?.fields.map((field) => field.id) ?? [];
    needRuleRights(db, gate, schema, own, id);
    const warnings = [...needRestorable(db, gate, schema, new Set([...own, ...links]), id), ...linksThen(store, builder, schema)];
    settleSingles(db, [...schema.fields.values()].filter((field) => field.type === 'link').filter((field) => field.tableId === id || field.options.tableId === id));
    return { value: { name, emptiedLinks: [], warnings }, way: 'back' };
  }, gate.userId, named);
}

function restoreField({ db: outside, store }: StructureContext, builder: Builder, baseId: Id<'base'>, id: Id<'field'>, named: Named): RestoreAnswer {
  const row = prepared(outside, `${FIELDS} AND f.id = ?`).get(baseId, id);
  if (!row || !mayTouchField(builder, row)) throw missing();
  const other = row['type'] === 'link' ? (JSON.parse(String(row['options'])) as LinkField['options']).reverseFieldId : null;
  const back = [row];
  if (other) {
    const end = prepared(outside, `${FIELDS} AND f.id = ?`).get(baseId, other);
    if (!end || !mayTouchField(builder, end)) throw missing();
    back.push(end);
  }
  return store.structure(baseId, (db) => {
    const names = back.map((one) => bringBack(db, one));
    const schema = freshSchema(db, baseId);
    // A rule on it was closed as long as the field was gone. Bringing it back opens the rule again.
    const ids = new Set(back.map((one) => one['id'] as Id<'field'>));
    needRuleRights(db, builder.gate, schema, ids);
    const warnings = [...needRestorable(db, builder.gate, schema, ids), ...linksThen(store, builder, schema)];
    settleSingles(db, back.flatMap((one) => { const field = schema.fields.get(one['id'] as Id<'field'>); return field?.type === 'link' ? [field] : []; }));
    return { value: { name: names[0] ?? '', emptiedLinks: [], warnings }, way: 'back' };
  }, builder.gate.userId, named);
}

/** While a link field was in the trash, a deleted record may have come back, and then a cell that takes one link has two. */
function settleSingles(db: Database, links: readonly LinkField[]): void {
  for (const field of links) if (field.options.single) { const { owner, sql } = sideOf(field); prepared(db, sql.keepLast).run(owner); }
}

function restoreView({ db, store, automations }: StructureContext, builder: Builder, baseId: Id<'base'>, id: Id<'view'>): RestoreAnswer {
  const row = prepared(db, `${VIEW} WHERE id = ? AND deleted_at IS NOT NULL AND table_id IN (SELECT id FROM tables WHERE base_id = ? AND deleted_at IS NULL)`).get(id, baseId);
  const view = row && viewFrom(row);
  if (!view || !seesView(builder, view) || !builder.gate.table(view.tableId).permissions.has(view.ownerId === null ? 'view.manage' : 'view.personal')) throw missing();
  if (automationsUsing(db, baseId, [id]).length > 0) automations?.finish(baseId);
  inTransaction(db, () => {
    prepared(db, 'UPDATE views SET deleted_at = NULL WHERE id = ?').run(id);
    if (!builder.gate.table(view.tableId).permissions.has('form.publishLink')) closeLinks(db, id);
  });
  store.viewsChanged(baseId);
  return { name: view.name, emptiedLinks: [], warnings: [] };
}

/** It was switched off when it was deleted, and stays so until somebody switches it on. */
function restoreAutomation({ db }: StructureContext, builder: Builder, baseId: Id<'base'>, id: Id<'automation'>): RestoreAnswer {
  if (!builder.may('automation.edit', { level: 'base', id: baseId })) throw missing();
  const { name } = trashedAutomation(db, baseId, id);
  inTransaction(db, () => { prepared(db, 'UPDATE automations SET deleted_at = NULL WHERE id = ?').run(id); });
  return { name, emptiedLinks: [], warnings: [] };
}
