import { phrase } from '@sharetable/shared';
import type { Id, ParcelFile, ParcelRecord } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import type { Examples } from '../reading/examples.ts';
import type { LineBreaks } from '../reading/lineBreaks.ts';
import { cellIn, choiceShape, choicesShape, filesShape, linkedShape, peopleShape, personShape } from './assumptions.ts';
import type { BaserowRow } from './assumptions.ts';
import type { PlannedTable } from './computed.ts';
import { losesDigits } from './digits.ts';
import type { PlannedField as Column } from './fields.ts';
import { fits } from './shapes.ts';
import { fieldId, optionId, recordId, userId } from './ids.ts';

export interface FileThere { url: string; name: string; filename: string; size: number | null }
/** What the reading of the tables collects besides their records. */
export interface Around {
  left: Leftovers; breaks: LineBreaks; /** Numbers with more digits than one has here, by field. */ digits: Examples<object>;
  /** What is there, also if it doesn't come along. A link with two sides counts on one. */ there: { files: number; links: number };
  /** Everybody who is named, by their ID there. */ people: Map<number, string>; /** Links with more than one record in a cell. */ several: Set<Id<'field'>>; now: string;
}
/** `files`: still to be fetched, and then put into the cell. */
interface ReadRow { record: ParcelRecord; files: { column: Column; files: FileThere[] }[] }
type Cells = ParcelRecord['cells'];

/** One row as a record. `number`: its place, for a table without numbers of its own. A cell that isn't what it should be is left out and said. */
export function readRow(table: PlannedTable, row: BaserowRow, around: Around, number: number | null): ReadRow {
  const { left, now, several, breaks } = around;
  const [cells, shown, files]: [Cells, Cells, ReadRow['files']] = [{}, {}, []];
  const record: ParcelRecord = { id: recordId(table.there.id, row.id), ...(number === null ? {} : { number }), createdAt: now, createdBy: null, modifiedBy: null, cells };
  for (const column of table.fields) {
    const { there, field, goes } = column;
    const value = cellIn(row, there.id);
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) { if (there.type === 'file') around.there.files += value.length; else if (there.type === 'link_row' && sideOf(field.options) !== 'to') around.there.links += value.length; }
    if (goes === 'record') { aboutRecord(record, there.type, value, around); continue; }
    if (goes === 'shown') { shown[field.id] = plain(value); continue; }
    if (goes === 'text') { const text = [plain(value)].flat().filter((one) => one !== null).join(', '); if (text !== '') cells[field.id] = text; breaks.see(field, text); continue; }
    if (field.type === 'attachment') {
      const list = fits(filesShape, value);
      if (list) { if (list.length > 0) files.push({ column, files: list.map(({ url, name, visible_name: visible, size }) => ({ url, name, filename: (visible || name).slice(0, 1000), size })) }); continue; }
    }
    const read = stored(column, value, around);
    breaks.see(field, read);
    if (typeof value === 'string' && typeof read === 'number' && losesDigits(value, read)) around.digits.see(field.id, { row: row.id, there: value, here: String(read) });
    if (read === undefined) left.add({ where: `${table.there.name} / ${there.name}`, what: 'value', how: 'missing', why: phrase('Baserow gave a value that can’t be read'), original: { row: row.id, value } });
    else if (read !== null) cells[field.id] = read;
    if (field.type === 'link' && Array.isArray(read) && read.length > 1) several.add(field.id);
  }
  // Also without a single result: one that was empty is compared, too.
  if (table.fields.some(({ goes }) => goes === 'shown')) record.shown = shown;
  return { record, files };
}
const sideOf = (options: unknown): unknown => (typeof options === 'object' && options !== null && 'side' in options ? options.side : null);

/** null: empty. undefined: it is something else than this type has there. */
function stored({ there, field }: Column, value: unknown, around: Around): unknown {
  switch (field.type) {
    case 'number': case 'currency': case 'duration': case 'rating': return numberFrom(value, field.type);
    case 'checkbox': return typeof value === 'boolean' ? value || null : undefined;
    case 'dateTime': return timeFrom(value);
    case 'date': return typeof value === 'string' && /^\d{4}-\d\d-\d\d/.test(value) ? value.slice(0, 10) : undefined;
    case 'singleSelect': { const choice = fits(choiceShape, value); return choice && optionId(choice.id); }
    case 'multiSelect': { const choices = fits(choicesShape, value); return choices && listOf(choices.map(({ id }) => optionId(id))); }
    case 'multiUser': { const people = fits(peopleShape, value); return people && listOf(people.map((one) => person(one, around))); }
    case 'link': { const rows = fits(linkedShape, value); return rows && listOf(rows.map(({ id }) => recordId(there.link_row_table_id!, id))); }
    default: return typeof value === 'string' ? value : undefined;
  }
}
const listOf = <T>(list: readonly T[]): T[] | null => (list.length > 0 ? [...new Set(list)] : null);
function numberFrom(value: unknown, type: string): number | null | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : Number.NaN;
  // No stars at all is an empty cell here.
  return Number.isFinite(number) ? (type === 'rating' && number === 0 ? null : number) : undefined;
}
function timeFrom(value: unknown): string | undefined {
  const at = typeof value === 'string' && /^\d{4}-\d\d-\d\d/.test(value) ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}
function person({ id, name }: { id: number; name: string }, { people }: Around): Id<'user'> {
  if (!people.has(id)) people.set(id, name);
  return userId(id);
}
/** Times and people that a row only tells if the table has a field for them. */
function aboutRecord(record: ParcelRecord, type: string, value: unknown, around: Around): void {
  if (type === 'autonumber') { if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) record.number = value; return; }
  if (type === 'created_on' || type === 'last_modified') { const at = timeFrom(value); if (at !== undefined) record[type === 'created_on' ? 'createdAt' : 'modifiedAt'] = at; return; }
  const who = fits(personShape, value);
  if (who) record[type === 'created_by' ? 'createdBy' : 'modifiedBy'] = person(who, around);
}

/** A result as people read it: names instead of whatever is around them. */
function plain(value: unknown, depth = 0): string | (string | null)[] | null {
  if (value === null || value === undefined || depth > 5) return null;
  if (Array.isArray(value)) return value.flatMap((one) => plain(one, depth + 1));
  if (typeof value !== 'object') return String(value);
  // A choice or an entry of a lookup, a person, a file, a link.
  for (const key of ['value', 'visible_name', 'name', 'label', 'url']) if (Object.hasOwn(value, key)) return plain((value as Record<string, unknown>)[key], depth + 1);
  return null;
}
export const withFiles = (record: ParcelRecord, column: Column, files: readonly ParcelFile[]): void => { if (files.length > 0) record.cells[fieldId(column.there.id)] = [...files]; };
