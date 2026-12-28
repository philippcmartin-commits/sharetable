import { AppError, phrase, spoken } from '@sharetable/shared';
import type { CellProblem, Field, Id, Said, StoredCell, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { cellOf, isEmptyCell } from '../cells/context.ts';
import { recast } from '../cells/recast.ts';
import { validateCell } from '../cells/validate.ts';
import type { Gate } from '../gate.ts';
import { linkRows, sideOf } from '../memory/linkRows.ts';
import type { LinkField, TableSchema } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { loadTrashed } from '../memory/tables.ts';
import { withOptions } from '../records/options.ts';
import type { SelectField } from '../records/options.ts';
import { Sight } from '../records/sight.ts';
import { textLookups } from '../records/textLookups.ts';

type RecordId = Id<'record'>;
export interface Conversion {
  /** With the options that the old values needed. */ field: Field;
  /** Every cell that has a value now. */ all: Map<RecordId, StoredCell>;
  /** Only those with another value than before; null is an emptied cell. */ changed: Map<RecordId, StoredCell>;
  /** Cells that lose something, without those in the trash. */ problems: CellProblem[];
  /** How many cells of records in the trash lose something. */ inTrash: number;
}
const isSelect = (field: Field): field is SelectField => field.type === 'singleSelect' || field.type === 'multiSelect';

/** Also those in the trash, because they can come back. */
function* everyRecord(stage: Stage, table: TableSchema, from: Field): Generator<{ record: StoredRecord; cell: StoredCell; inTrash: boolean }> {
  for (const record of stage.records(table.id)) yield { record, cell: cellOf(record, from), inTrash: false };
  for (const row of prepared(stage.db, 'SELECT id FROM records WHERE table_id = ? AND deleted_at IS NOT NULL').all(table.id)) {
    const record = loadTrashed(stage.db, table, row['id'] as RecordId);
    if (record) yield { record, cell: from.type === 'link' ? linkRows(stage.db, from, record.id).map((link) => link.id) : cellOf(record, from), inTrash: true };
  }
}

/** Every cell of the field as a value of the new type. `stage` still has the old one. */
export function convertCells(stage: Stage, gate: Gate, table: TableSchema, from: Field, wanted: Field): Conversion {
  const find = textLookups(stage, gate, new Sight(stage, gate));
  let to = wanted;
  if (isSelect(to)) {
    const names = new Set<string>();
    for (const { cell } of everyRecord(stage, table, from)) for (const name of recast(from, to, cell, stage.context, find).newOptions ?? []) names.add(name);
    if (names.size > 0) to = withOptions(to, [...names]);
  }
  return walk(stage, table, from, to, (cell) => recast(from, to, cell, stage.context, find));
}

/** The type stays, but fewer values are allowed: removed options, a lower maximum, one link instead of several. */
export function narrowCells(stage: Stage, table: TableSchema, from: Field, to: Field): Conversion {
  return walk(stage, table, from, to, (cell) => {
    if (to.type === 'singleSelect' && !to.options.options.some((option) => option.id === cell)) return { cell: null, problem: phrase('This option was removed') };
    if (isSelect(to) && Array.isArray(cell)) {
      const left = (cell as string[]).filter((id) => to.options.options.some((option) => option.id === id));
      return { cell: (left.length > 0 ? left : null) as StoredCell, ...(left.length < cell.length ? { problem: phrase('This option was removed') } : {}) };
    }
    if (to.type === 'link') return Array.isArray(cell) && cell.length > 1 ? { cell: cell.slice(0, 1) as StoredCell, problem: phrase('This field takes one record, so only the first one is kept') } : { cell };
    try { return { cell: validateCell(to, cell) }; } catch (error) {
      if (error instanceof AppError) return { cell: null, problem: error.said };
      throw error;
    }
  });
}
export function mayNarrow(from: Field, to: Field): boolean {
  if (isSelect(from) && isSelect(to)) { const kept = new Set(to.options.options.map((option) => option.id)); return from.options.options.some((option) => !kept.has(option.id)); }
  if (from.type === 'link' && to.type === 'link') return to.options.single && !from.options.single;
  if (from.type === 'number' && to.type === 'number') return from.options.allowNegative && !to.options.allowNegative;
  return from.type === 'rating' && to.type === 'rating' && to.options.max < from.options.max;
}

function walk(stage: Stage, table: TableSchema, from: Field, field: Field, change: (cell: StoredCell) => { cell: StoredCell; problem?: Said }): Conversion {
  const conversion: Conversion = { field, all: new Map(), changed: new Map(), problems: [], inTrash: 0 };
  for (const { record, cell, inTrash } of everyRecord(stage, table, from)) {
    if (isEmptyCell(cell)) continue;
    const { cell: next, problem } = change(cell);
    if (next !== null) conversion.all.set(record.id, next);
    if (JSON.stringify(next) !== JSON.stringify(cell)) conversion.changed.set(record.id, next);
    if (problem && inTrash) conversion.inTrash += 1;
    else if (problem) conversion.problems.push({ recordId: record.id, message: spoken(problem) });
  }
  return conversion;
}

/** Cells of any type except links. null empties the cell. */
export function writeCells(db: Database, fieldId: Id<'field'>, cells: ReadonlyMap<RecordId, StoredCell>): void {
  for (const [id, cell] of cells) prepared(db, 'UPDATE records SET cells = json_patch(cells, json_object(?1, json(?2))) WHERE id = ?3').run(fieldId, JSON.stringify(cell), id);
}
/** Whatever is stored for the field, calculated or not. Links have their own rows. */
export function clearCells(db: Database, tableId: Id<'table'>, fieldId: Id<'field'>): void {
  prepared(db, "UPDATE records SET cells = json_remove(cells, '$.' || ?1), computed = json_remove(computed, '$.' || ?1) WHERE table_id = ?2").run(fieldId, tableId);
}

/** Links of a field that was just made, always seen from its own side. */
export function writeLinks(db: Database, field: LinkField, cells: ReadonlyMap<RecordId, StoredCell>): void {
  const { owner, sql } = sideOf(field);
  const ends = new Map<RecordId, number>();
  for (const [id, cell] of cells) {
    ((cell ?? []) as RecordId[]).forEach((other, index) => {
      const end = (ends.get(other) ?? 0) + 1;
      ends.set(other, end);
      prepared(db, sql.insert).run(owner, id, other, index + 1, end);
    });
  }
}
export const dropLinks = (db: Database, field: LinkField): void => { prepared(db, 'DELETE FROM links WHERE link_field_id = ?').run(sideOf(field).owner); };
/** Leaves only the links the cells still have. */
export function trimLinks(db: Database, field: LinkField, cells: ReadonlyMap<RecordId, StoredCell>): void {
  const { owner, sql } = sideOf(field);
  for (const [id, cell] of cells) {
    const kept = new Set((cell ?? []) as RecordId[]);
    for (const row of linkRows(db, field, id)) if (!kept.has(row.id)) prepared(db, sql.remove).run(owner, id, row.id);
  }
}

/** "Last modified" of chosen fields, as far back as the history goes. */
export function fillModified(db: Database, field: Extract<Field, { type: 'modifiedTime' | 'modifiedBy' }>): void {
  clearCells(db, field.tableId, field.id);
  if (!field.options.watchedFieldIds) return;
  const value = field.type === 'modifiedTime' ? 'v.at' : "json_extract(v.cause, '$.userId')";
  prepared(db, `UPDATE records SET computed = json_patch(computed, json_object(?1, ${value}))
    FROM (SELECT record_id, max(seq) AS seq FROM events WHERE table_id = ?2 AND kind IN ('recordCreated', 'recordUpdated')
      AND EXISTS (SELECT 1 FROM json_each(?3) w WHERE json_type(changes, '$.' || w.value) IS NOT NULL) GROUP BY record_id) e
    JOIN events v ON v.seq = e.seq WHERE records.id = e.record_id AND records.table_id = ?2`)
    .run(field.id, field.tableId, JSON.stringify(field.options.watchedFieldIds));
}
