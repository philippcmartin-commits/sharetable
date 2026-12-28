import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { newId, PARCEL_LIMITS, PARCEL_VERSION, phrase } from '@sharetable/shared';
import type { Field, Id, ImportTable, Parcel, ParcelField, ParcelRecord, ParcelTable } from '@sharetable/shared';
import { Leftovers } from '../../data/moving/parcel/left.ts';
import type { Progress } from '../../data/moving/progress.ts';
import type { Room } from '../files/place.ts';
import { ArrivingColumn, ColumnOptions, MOST_OPTIONS, RecordNames } from './cells.ts';
import type { CsvSource, TablePlan } from './plan.ts';
import { recordsOf } from './read.ts';

interface Writing {
  room: Room; tables: readonly TablePlan[]; /** All files, also those that become no table. */ sources: readonly CsvSource[];
  base: { name: string; timeZone: string }; /** Whoever imports it is the one who made the records. */ by: Id<'user'>; now: string; progress: Progress;
}
type Column = ImportTable['columns'][number];
interface Collected { options: Map<Column, ColumnOptions>; names: RecordNames | null }

/** The same in every pass over the file, so that a link can be written before the record it leads to. */
const recordIdOf = (table: number, line: number): Id<'record'> => `rec${String(table).padStart(4, '0')}${String(line).padStart(10, '0')}`;

/** Several CSV files as one parcel. Goes through each twice: for the choices and names first, because fields and links need them. */
export async function writeCsvParcel({ room, tables, sources, base, by, now, progress }: Writing): Promise<string> {
  const folder = join(room.path, 'parcel');
  await mkdir(join(folder, 'records'), { recursive: true });
  progress.begin('reading', tables.reduce((sum, { source: { look } }) => sum + look.rows * 2, 0));
  const left = new Leftovers();
  const collected = new Map<number, Collected>();
  for (const [at, table] of tables.entries()) collected.set(table.file, await collect(table, at, tables.some(({ columns }) => columns.some(({ linkTo }) => linkTo === table.file)), progress));

  const ids = new Map(tables.map(({ file }) => [file, newId('table')]));
  const written: ParcelTable[] = [];
  for (const [at, table] of tables.entries()) {
    const id = ids.get(table.file)!;
    const columns = table.columns.map((column): ArrivingColumn => {
      const where = `${table.name} / ${column.name}`;
      const field = { id: newId('field'), tableId: id, name: column.name, description: '', ...contentOf(column, ids, collected.get(table.file)!) } as Field;
      if (field.type !== column.type && field.type !== 'link') {
        left.add({ where, what: 'field', how: 'changed', why: phrase('It is text, because it has more than {most} different values, too many for choices', { most: String(MOST_OPTIONS) }) });
      }
      if (table.unasked.has(column.source)) left.add({ where, what: 'field', how: 'changed', why: phrase('It is text, because its numbers or days can be read in two ways and nothing in the column says which one is right') });
      return new ArrivingColumn({ field, column, where, left, timeZone: base.timeZone, names: column.linkTo === null ? null : collected.get(column.linkTo)!.names });
    });
    const records = await writeRecords(join(folder, 'records', `${id}.jsonl`), { table, at, columns, by, now, progress, room });
    written.push({
      id, name: table.name, description: '', primaryFieldId: columns[0]!.field.id, views: [], nextNumber: null, records,
      fields: columns.map((column): ParcelField => { const { tableId: _, ...field } = column.finish(); return { ...field, compare: false }; }),
    });
    for (const why of table.source.look.notes) left.add({ where: table.name, what: 'other', how: 'changed', why });
    if (table.source.look.tooWide > 0) {
      left.add({ where: table.name, what: 'value', how: 'missing', why: phrase('These rows have more values than a file can have columns. What is beyond that is left out'), count: table.source.look.tooWide });
    }
  }
  for (const { file, filename, look } of sources) {
    if (!ids.has(file)) left.add({ where: filename, what: 'other', how: 'missing', why: look.columns.length === 0 ? phrase('The file is empty') : phrase('This file was not chosen') });
    for (const { source, name, isEmpty } of ids.has(file) ? look.columns : []) {
      if (!isEmpty && !tables.find((table) => table.file === file)!.columns.some((column) => column.source === source)) left.add({ where: `${filename} / ${name}`, what: 'field', how: 'missing', why: phrase('This column was not chosen') });
    }
  }
  const parcel: Parcel = {
    format: 'sharetable-parcel', version: PARCEL_VERSION, from: { program: 'CSV files', id: null, readAt: now }, base,
    people: [{ id: by, name: '', email: null }], tables: written, automations: [], interfaces: [], left: left.entries.slice(0, PARCEL_LIMITS.left),
  };
  const text = JSON.stringify(parcel);
  room.take(Buffer.byteLength(text));
  await writeFile(join(folder, 'parcel.json'), text);
  return folder;
}

async function collect({ source, columns }: TablePlan, at: number, isTarget: boolean, progress: Progress): Promise<Collected> {
  const options = new Map(columns.filter(({ type, linkTo }) => type === 'singleSelect' && linkTo === null).map((column) => [column, new ColumnOptions()]));
  const names = isTarget ? new RecordNames() : null;
  if (options.size === 0 && !names) { progress.add(source.look.rows); return { options, names }; }
  for await (const rows of recordsOf(source.path, source.look, source.look.hasHeader)) {
    progress.check();
    for (const { line, values } of rows) {
      for (const [column, found] of options) found.add(values[column.source] ?? '');
      names?.add(values[columns[0]!.source] ?? '', recordIdOf(at, line));
    }
    progress.add(rows.length);
  }
  return { options, names };
}

function contentOf(column: Column, ids: ReadonlyMap<number, Id<'table'>>, { options }: Collected): { type: Field['type']; options: unknown } {
  const { type, precision, linkTo } = column;
  if (linkTo !== null) return { type: 'link', options: { tableId: ids.get(linkTo)!, reverseFieldId: null, side: 'from', single: false } };
  switch (type) {
    case 'number': return { type, options: { precision, allowNegative: true } };
    case 'date': return { type, options: { format: 'local' } };
    case 'dateTime': return { type, options: { format: 'local', hour12: false, timeZone: null } };
    case 'longText': return { type, options: { rich: false } };
    case 'singleSelect': { const found = options.get(column)?.options(); return found ? { type, options: { options: found } } : { type: 'text', options: {} }; }
    default: return { type, options: {} };
  }
}

interface Lines { table: TablePlan; at: number; columns: readonly ArrivingColumn[]; by: Id<'user'>; now: string; progress: Progress; room: Room }
async function writeRecords(path: string, { table: { source }, at, columns, by, now, progress, room }: Lines): Promise<number> {
  let count = 0;
  await pipeline(async function* lines() {
    for await (const rows of recordsOf(source.path, source.look, source.look.hasHeader)) {
      progress.check();
      let text = '';
      for (const { line, values } of rows) {
        const cells: ParcelRecord['cells'] = {};
        for (const one of columns) { const cell = one.cell(values[one.column.source] ?? '', line); if (cell !== null) cells[one.field.id] = cell; }
        count += 1;
        text += `${JSON.stringify({ id: recordIdOf(at, line), number: count, createdAt: now, createdBy: by, modifiedBy: by, cells } satisfies ParcelRecord)}\n`;
      }
      room.take(Buffer.byteLength(text));
      yield text;
      progress.add(rows.length);
    }
  }, createWriteStream(path));
  return count;
}
