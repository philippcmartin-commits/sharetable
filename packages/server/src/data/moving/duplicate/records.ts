import type { Field, FieldDefault, Id, StoredCell } from '@sharetable/shared';
import { inPassingTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import type { BaseSchema, TableSchema } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { Progress } from '../progress.ts';
import type { CopiedFiles } from './files.ts';
import { ownResults } from './results.ts';

type Cells = Record<string, StoredCell>;

/** What a cell is in the copy of its field: options and files have new IDs. */
export function copiedCell(cell: StoredCell, { from, to }: { from: Field; to: Field }, recordId: Id<'record'>, renewal: Renewal, files: CopiedFiles): StoredCell {
  if (from.type === 'singleSelect' || from.type === 'multiSelect') return renewal.inside(cell);
  if (from.type === 'attachment') { const ids = files.rows((cell ?? []) as Id<'attachment'>[], recordId, to); return ids.length > 0 ? ids : null; }
  return cell;
}

/** What new records begin with, also in the copy. Only options have other IDs there: in a text an ID is a text. */
export const copiedDefault = (schema: BaseSchema, { id, type }: Field, renewal: Renewal): FieldDefault | null => {
  const begins = schema.defaults.get(id) ?? null;
  return type === 'singleSelect' || type === 'multiSelect' ? renewal.inside(begins) : begins;
};

interface Records { db: Database; still: { db: Database; schema: BaseSchema }; table: TableSchema; to: Id<'table'>; /** By the old ID. */ fields: ReadonlyMap<string, Field>; renewal: Renewal; files: CopiedFiles; progress: Progress }

/**
 * Copies the rows as they are, with numbers, times and people, but without the links. The results come along too: they belong to the same moment as the cells, and
 * working them out again would take many times as long.
 */
export async function copyRecords({ db, still, table, to, fields, renewal, files, progress }: Records): Promise<void> {
  const [own, pace] = [ownResults(still.schema, table.id), new Pace(50, 1000, 20)];
  const old = new Map(table.fields.map((field) => [field.id as string, field]));
  const isOwn = (id: Id<'record'>): boolean => prepared(still.db, 'SELECT 1 FROM records WHERE id = ? AND table_id = ? AND deleted_at IS NULL').get(id, table.id) !== undefined;
  /** `turn` gets the cells of fields that are still there, under their new IDs. */
  const turned = (text: string, turn: (cell: StoredCell, from: Field, to: Field) => StoredCell): string => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(text) as Cells).flatMap(([id, cell]) => {
    const [before, after] = [old.get(id), fields.get(id)];
    const value = before && after ? turn(cell, before, after) : null;
    return after && value !== null ? [[after.id, value]] : [];
  })));
  const result = (cell: StoredCell, { id }: Field): StoredCell => {
    if (!own.has(id)) return cell;
    renewal.knowRecordsIn(JSON.stringify(cell), isOwn);
    return renewal.inside(cell);
  };
  for (let after = Number.MIN_SAFE_INTEGER; ;) {
    progress.check();
    const count = await pace.piece((size) => {
      const rows = prepared(still.db, `SELECT id, number, cells, computed, created_at, created_by, modified_at, modified_by, edited_at FROM records
        WHERE table_id = ? AND number > ? AND deleted_at IS NULL ORDER BY number LIMIT ?`).all(table.id, after, size);
      inPassingTransaction(db, () => {
        // The rows of files are written before the record they belong to.
        db.exec('PRAGMA defer_foreign_keys = ON');
        for (const row of rows) {
          const id = renewal.id('record', row['id'] as Id<'record'>);
          const cells = turned(String(row['cells']), (cell, from, field) => copiedCell(cell, { from, to: field }, id, renewal, files));
          prepared(db, 'INSERT INTO records (id, table_id, number, cells, computed, created_at, created_by, modified_at, modified_by, edited_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
            id, to, Number(row['number']), cells, turned(String(row['computed']), result), row['created_at'] as string, row['created_by'] as string | null,
            row['modified_at'] as string, row['modified_by'] as string | null, row['edited_at'] === null ? null : turned(String(row['edited_at']), (time) => time),
          );
        }
      });
      after = Number(rows.at(-1)?.['number'] ?? after);
      return rows.length;
    });
    if (count === 0) break;
    await files.settle();
    progress.add(count);
  }
  const next = Number(prepared(still.db, 'SELECT next_number FROM tables WHERE id = ?').get(table.id)?.['next_number'] ?? 1);
  inPassingTransaction(db, () => { prepared(db, 'UPDATE tables SET next_number = ? WHERE id = ?').run(next, to); });
}
