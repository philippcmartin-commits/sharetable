import { parcelRecordSchema, phrase } from '@sharetable/shared';
import type { Id, ParcelRecord, Said, StoredCell } from '@sharetable/shared';
import { inPassingTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';
import { readJson } from '../parcel/json.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { ParcelSource } from '../parcel/source.ts';
import type { Progress } from '../progress.ts';
import { arrivingCells, editTimes } from './cells.ts';
import type { ArrivingCells } from './cells.ts';
import { arriveComments } from './comments.ts';
import { unfit } from './fieldInput.ts';
import type { ArrivingFiles, CopiedFile } from './files.ts';
import type { ArrivingPeople } from './people.ts';
import type { ArrivingTable } from './structure.ts';

/** Higher ones are no numbers that a table of ours could ever have reached. */
const HIGHEST_NUMBER = 1_000_000_000_000;

/** What all passes over the records need. */
export interface Unpacking {
  db: Database; baseId: Id<'base'>; source: ParcelSource; renewal: Renewal; people: ArrivingPeople; files: ArrivingFiles; left: Leftovers; progress: Progress; now: string; /** Who imports or restores. */ userId: Id<'user'>;
}
interface RecordCounts { records: number; filesThere: number; files: number; commentsThere: number; comments: number }

/** Reads one line. `why`: what is wrong with it. */
export function recordFrom(line: string | null): ParcelRecord | { why: Said } {
  if (line === null) return { why: phrase('This record is too large') };
  const json = readJson(line);
  if (!json) return { why: phrase('This line cannot be read') };
  const parsed = parcelRecordSchema.safeParse(json.value);
  return parsed.success ? parsed.data : { why: phrase('This line is not a record: {path} {problem}', { path: parsed.error.issues[0]?.path.join('.') ?? '', problem: unfit(parsed.error) }) };
}

interface Ready { there: ParcelRecord; found: ArrivingCells; files: Map<string, CopiedFile[]>; /** false: another one has its ID. */ arrived: boolean }

/** First pass: all records of a table with their cells and files. Links need both ends, and results need everything. */
export async function arriveRecords(around: Unpacking, table: ArrivingTable, counts: RecordCounts): Promise<void> {
  const { db, source, progress } = around;
  const [reading, pace] = [new Pace(50, 500, 20), new Pace(100, 500, 100)];
  const numbers = new Numbers();
  for await (const lines of source.lines(table.there.id)) {
    const ready: Ready[] = [];
    for (let at = 0; at < lines.length;) {
      progress.check();
      at += await reading.piece((size) => {
        const some = lines.slice(at, at + size);
        inPassingTransaction(db, () => { for (const line of some) ready.push(...readLine(around, table, line)); });
        return some.length;
      });
    }
    for (const one of ready) one.files = await copyFiles(around, table, one.there, one.found);
    for (let at = 0; at < ready.length;) {
      progress.check();
      at += await pace.piece((size) => {
        const some = ready.slice(at, at + size);
        inPassingTransaction(db, () => { for (const one of some) one.arrived = insertRecord(around, table, one, numbers, counts); });
        return some.length;
      });
    }
    for (const { found, files, arrived } of ready) {
      const copied = [...files.values()].flat();
      counts.filesThere += found.files.reduce((sum, one) => sum + one.files.length, 0);
      if (!arrived) { await around.files.remove(copied); continue; }
      around.files.kept(copied);
      counts.records += 1;
      counts.files += copied.length;
    }
    progress.add(lines.length);
  }
  await numbers.settle(db, table, pace);
}

/** Nothing if it is no record. */
function readLine(around: Unpacking, table: ArrivingTable, line: string | null): Ready[] {
  const there = recordFrom(line);
  if (!('why' in there)) return [{ there, found: arrivingCells({ ...around, table }, there), files: new Map(), arrived: false }];
  around.left.add({ where: table.name, what: 'record', how: 'missing', why: there.why, ...(line === null ? {} : { original: line.slice(0, 2000) }) });
  return [];
}

async function copyFiles({ files, left, progress }: Unpacking, table: ArrivingTable, there: ParcelRecord, found: ArrivingCells): Promise<Ready['files']> {
  const copied: Ready['files'] = new Map();
  for (const { field, files: wanted } of found.files) {
    const some: CopiedFile[] = [];
    for (const one of wanted) {
      progress.check();
      const file = await files.copy(one);
      if (typeof file === 'string') left.add({ where: `${table.name} / ${field.name}`, what: 'file', how: 'missing', why: file, original: { record: there.number ?? there.id, filename: one.filename } });
      else some.push(file);
    }
    copied.set(field.id, some);
  }
  return copied;
}

/** false: another record has the same ID. */
function insertRecord(around: Unpacking, table: ArrivingTable, { there, found, files: copied }: Ready, numbers: Numbers, counts: RecordCounts): boolean {
  const { db, renewal, people, files, left, now } = around;
  const id = renewal.id('record', there.id);
  if (prepared(db, 'SELECT 1 FROM records WHERE id = ?').get(id)) {
    left.add({ where: table.name, what: 'record', how: 'missing', why: phrase('Another record has the same ID'), original: { record: there.number ?? there.id } });
    return false;
  }
  const createdAt = new Date(there.createdAt).toISOString();
  const [createdBy, modifiedBy] = [people.find(there.createdBy), people.find(there.modifiedBy)];
  const cells = { ...found.cells };
  for (const [fieldId, some] of copied) if (some.length > 0) cells[fieldId] = some.map((file) => file.id) as StoredCell;
  prepared(db, 'INSERT INTO records (id, table_id, number, cells, computed, created_at, created_by, modified_at, modified_by, edited_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id, table.id, numbers.take(db, table, there.number, left), JSON.stringify(cells), JSON.stringify(found.computed), createdAt, createdBy,
    there.modifiedAt ? new Date(there.modifiedAt).toISOString() : createdAt, there.modifiedAt ? modifiedBy : modifiedBy ?? createdBy, editTimes(table, there),
  );
  for (const { field } of found.files) for (const file of copied.get(field.id) ?? []) files.insert(file, id, field, createdBy, now);
  renewal.recordArrived(there.id, id);
  counts.commentsThere += there.comments?.length ?? 0;
  counts.comments += arriveComments(around, table, there, id);
  return true;
}

/** The numbers of the records of one table. Those without one get theirs at the end, after the highest. */
class Numbers {
  #highest = 0;
  #without = 0;
  /** Negative until the end, because the numbers that are still to come aren't known. */
  take(db: Database, table: ArrivingTable, wanted: number | undefined, left: Leftovers): number {
    if (wanted !== undefined && wanted <= HIGHEST_NUMBER && !prepared(db, 'SELECT 1 FROM records WHERE table_id = ? AND number = ?').get(table.id, wanted)) {
      this.#highest = Math.max(this.#highest, wanted);
      return wanted;
    }
    if (wanted !== undefined) left.add({ where: table.name, what: 'value', how: 'changed', why: phrase('Another record has this number, or it is too high, so the record got a new one'), original: wanted });
    this.#without += 1;
    return -this.#without;
  }
  async settle(db: Database, table: ArrivingTable, pace: Pace): Promise<void> {
    for (let done = 0; done < this.#without;) {
      done += await pace.piece((size) => {
        inPassingTransaction(db, () => { prepared(db, 'UPDATE records SET number = ?1 - number WHERE table_id = ?2 AND number < 0 AND number >= ?3 AND number < ?4').run(this.#highest, table.id, -(done + size), -done); });
        return size;
      });
    }
    const next = this.#highest + this.#without + 1;
    prepared(db, 'UPDATE tables SET next_number = ? WHERE id = ?').run(Math.max(next, Math.min(table.there.nextNumber ?? next, HIGHEST_NUMBER)), table.id);
  }
}
