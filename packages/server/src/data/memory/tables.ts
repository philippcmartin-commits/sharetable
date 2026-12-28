import type { Id, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { linksOfField } from './linkRows.ts';
import { linkFieldsOf } from './schema.ts';
import type { TableSchema } from './schema.ts';
import { prepared } from './statements.ts';
import type { Row } from './statements.ts';

// no text
const COLUMNS = 'id, table_id, number, revision, cells, computed, created_at, created_by, modified_at, modified_by, edited_at';

const PIECE = 1000;

/** All records of a table that are not in the trash, with their links. Stops after each piece, for whoever wants to make a break there. */
export function* loadingTable(db: Database, table: TableSchema): Generator<void, Map<Id<'record'>, StoredRecord>> {
  const records = new Map<Id<'record'>, StoredRecord>();
  const known = new Set<string>(table.fields.map((field) => field.id));
  // No statement stays open during a break, so others can write and read meanwhile.
  const piece = prepared(db, `SELECT ${COLUMNS} FROM records WHERE table_id = ? AND number > ? AND deleted_at IS NULL ORDER BY number LIMIT ${PIECE}`);
  let last = Number.MIN_SAFE_INTEGER;
  for (let rows = piece.all(table.id, last); rows.length > 0; rows = rows.length < PIECE ? [] : piece.all(table.id, last)) {
    for (const row of rows) {
      const record = recordFrom(row, known);
      records.set(record.id, record);
      last = record.number;
    }
    yield;
  }
  for (const field of linkFieldsOf(table)) {
    const links = linksOfField(db, field);
    for (const [index, { mine, theirs }] of links.entries()) {
      if (index % (PIECE * 10) === 0) yield;
      const cells = records.get(mine)?.cells;
      const linked = cells?.[field.id] as Id<'record'>[] | undefined;
      if (linked) linked.push(theirs);
      else if (cells) cells[field.id] = [theirs];
    }
    yield;
  }
  return records;
}
/** The same without breaks. */
export function loadTable(db: Database, table: TableSchema): Map<Id<'record'>, StoredRecord> {
  const loading = loadingTable(db, table);
  let step = loading.next();
  while (!step.done) step = loading.next();
  return step.value;
}

/** Without its links. undefined: not there, or in the trash. */
export function loadRecord(db: Database, fieldsOf: (tableId: Id<'table'>) => ReadonlySet<string>, id: Id<'record'>): StoredRecord | undefined {
  const row = prepared(db, `SELECT ${COLUMNS} FROM records WHERE id = ? AND deleted_at IS NULL`).get(id);
  return row && recordFrom(row, fieldsOf(row['table_id'] as Id<'table'>));
}
/** The next records of a table after a number, in its order, without their links. */
export const loadSome = (db: Database, tableId: Id<'table'>, known: ReadonlySet<string>, after: number, most: number): StoredRecord[] =>
  prepared(db, `SELECT ${COLUMNS} FROM records WHERE table_id = ? AND number > ? AND deleted_at IS NULL ORDER BY number LIMIT ?`).all(tableId, after, most).map((row) => recordFrom(row, known));

/** A record in the trash, without its links. undefined: not there. */
export function loadTrashed(db: Database, table: TableSchema, id: Id<'record'>): StoredRecord | undefined {
  const row = prepared(db, `SELECT ${COLUMNS} FROM records WHERE id = ? AND table_id = ? AND deleted_at IS NOT NULL`).get(id, table.id);
  return row && recordFrom(row, new Set(table.fields.map((field) => field.id)));
}

/** Cells of fields in the trash stay in the database and are left out here. */
function recordFrom(row: Row, known: ReadonlySet<string>): StoredRecord {
  const cells = Object.assign(JSON.parse(String(row['cells'])), JSON.parse(String(row['computed']))) as StoredRecord['cells'];
  for (const id of Object.keys(cells) as Id<'field'>[]) if (!known.has(id)) delete cells[id];
  const editedAt = row['edited_at'] === null ? {} : { editedAt: JSON.parse(String(row['edited_at'])) as NonNullable<StoredRecord['editedAt']> };
  return {
    ...editedAt, id: row['id'] as Id<'record'>, tableId: row['table_id'] as Id<'table'>, number: Number(row['number']), revision: Number(row['revision']), cells,
    createdAt: String(row['created_at']), createdBy: row['created_by'] as Id<'user'> | null, modifiedAt: String(row['modified_at']), modifiedBy: row['modified_by'] as Id<'user'> | null,
  };
}
