import { COMPUTED_TYPES, PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { Field, Id, ParcelFile, ParcelRecord, StoredRecord } from '@sharetable/shared';
import type { TableSchema } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';
import type { Leftovers } from '../parcel/left.ts';
import { plainOf } from '../parcel/plain.ts';
import type { Progress } from '../progress.ts';
import type { StillBase } from './still.ts';

/** What the records name, collected while they are read. */
export interface Named { people: Set<string>; files: Map<string, ParcelFile> }

/** The table as lines of a parcel, some at a time. `counted` is told how many there are. */
export async function* recordLines(still: StillBase, table: TableSchema, around: { comparable: ReadonlySet<string>; named: Named; left: Leftovers; progress: Progress; counted(count: number): void }): AsyncGenerator<string> {
  const { comparable, named, left, progress, counted } = around;
  const pace = new Pace(50, 1000);
  let after = Number.MIN_SAFE_INTEGER;
  for (let isOver = false; !isOver;) {
    progress.check();
    const lines = await pace.piece((size) => {
      const records = still.some(table, after, size);
      isOver = records.length < size;
      after = records.at(-1)?.number ?? after;
      return records.flatMap((record) => {
        const line = lineOf(still, table, record, comparable, named);
        if (line === null) left.add({ where: `${table.name} / ${record.number}`, what: 'record', how: 'missing', why: phrase('This record is too large') });
        return line ?? [];
      });
    });
    progress.add(lines.length);
    counted(lines.length);
    if (lines.length > 0) yield lines.join('\n');
  }
}

/** null: too long. The results are left out first, because they can be worked out again. */
function lineOf(still: StillBase, table: TableSchema, record: StoredRecord, comparable: ReadonlySet<string>, named: Named): string | null {
  const packed = packedRecord(still, table, record, comparable, named);
  const line = JSON.stringify(packed);
  if (Buffer.byteLength(line) <= PARCEL_LIMITS.lineBytes) return line;
  const { shown: _, ...rest } = packed;
  const shorter = JSON.stringify(rest);
  return Buffer.byteLength(shorter) <= PARCEL_LIMITS.lineBytes ? shorter : null;
}

function packedRecord(still: StillBase, table: TableSchema, record: StoredRecord, comparable: ReadonlySet<string>, named: Named): ParcelRecord {
  const cells: Record<string, unknown> = {};
  const shown: Record<string, unknown> = {};
  for (const field of table.fields) {
    const cell = record.cells[field.id] ?? null;
    if (cell === null) continue;
    if (COMPUTED_TYPES.has(field.type)) { if (comparable.has(field.id)) shown[field.id] = plainOf(field, cell, still.context); continue; }
    if (field.type === 'attachment') { cells[field.id] = filesOf(still, cell as Id<'attachment'>[], named); continue; }
    if (namesPeople(field)) for (const id of [cell].flat()) named.people.add(String(id));
    cells[field.id] = cell;
  }
  for (const id of [record.createdBy, record.modifiedBy]) if (id !== null) named.people.add(id);
  const { id, number, createdAt, createdBy, modifiedAt, modifiedBy, editedAt } = record;
  return { id, number, createdAt, createdBy, modifiedAt, modifiedBy, cells, ...(editedAt ? { editedAt } : {}), ...(comparable.size > 0 ? { shown } : {}) };
}
const namesPeople = ({ type }: Field): boolean => type === 'singleUser' || type === 'multiUser' || type === 'modifiedBy';

function filesOf({ db }: StillBase, ids: readonly Id<'attachment'>[], named: Named): ParcelFile[] {
  return ids.flatMap((id) => {
    const row = prepared(db, 'SELECT storage_name, filename, size, sha256 FROM attachments WHERE id = ?').get(id);
    if (!row) return [];
    const file = { path: String(row['storage_name']), filename: String(row['filename']), size: Number(row['size']), sha256: String(row['sha256']) };
    named.files.set(file.path, file);
    return [file];
  });
}
