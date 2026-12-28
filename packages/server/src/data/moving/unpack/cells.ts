import { AppError, isId, parcelFileSchema, phrase } from '@sharetable/shared';
import type { Field, ParcelFile, ParcelRecord, Said, StoredCell } from '@sharetable/shared';
import { instantFrom, validateCell } from '../../cells/validate.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { ArrivingPeople } from './people.ts';
import type { ArrivingTable } from './structure.ts';

const LONGEST_TEXT = 100_000;
const MOST_FILES = 5000;
const TEXT: ReadonlySet<Field['type']> = new Set(['text', 'longText', 'url', 'email', 'phone']);
export interface ArrivingCells {
  cells: Record<string, StoredCell>; /** Of fields that the server fills. */ computed: Record<string, StoredCell>;
  files: { field: Field; files: ParcelFile[] }[];
}
interface Around { table: ArrivingTable; renewal: Renewal; people: ArrivingPeople; left: Leftovers }

/** The cells of one record, each checked like one in a request. What doesn't fit is left out and said. Links and files are only collected or left to others. */
export function arrivingCells({ table, renewal, people, left }: Around, record: ParcelRecord): ArrivingCells {
  const found: ArrivingCells = { cells: {}, computed: {}, files: [] };
  const lose = (name: string, value: unknown, why: Said, what: 'value' | 'file' | 'person' = 'value', how: 'missing' | 'changed' = 'missing'): void => {
    left.add({ where: `${table.name} / ${name}`, what, how, why, original: { record: record.number ?? record.id, value } });
  };
  for (const [id, value] of Object.entries(record.cells)) {
    const known = table.fields.get(id);
    if (!known) { if (!table.there.fields.some((field) => field.id === id)) lose(id.slice(0, 30), value, phrase('There is no such field in this table')); continue; }
    const { field, isText } = known;
    if (value === null || value === undefined || isText || field.type === 'link') continue;
    if (field.type === 'attachment') {
      const files = filesIn(value, (one, why) => { lose(field.name, one, why, 'file'); });
      if (files.length > 0) found.files.push({ field, files });
      continue;
    }
    try {
      const cell = field.type === 'modifiedTime' || field.type === 'modifiedBy' ? watched(field, value, people) : cellFrom(field, value, { renewal, people, lose });
      if (cell !== null) (field.type === 'modifiedTime' || field.type === 'modifiedBy' ? found.computed : found.cells)[field.id] = cell;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      lose(field.name, value, error.said);
    }
  }
  for (const [id, { field, isText }] of table.fields) if (isText) { const text = shownText(record.shown, id); if (text) found.cells[field.id] = text.slice(0, LONGEST_TEXT); }
  return found;
}

type Lose = (name: string, value: unknown, why: Said, what?: 'value' | 'file' | 'person', how?: 'missing' | 'changed') => void;
function cellFrom(field: Field, value: unknown, { renewal, people, lose }: { renewal: Renewal; people: ArrivingPeople; lose: Lose }): StoredCell {
  if (field.type === 'singleSelect' || field.type === 'multiSelect') return validateCell(field, renewal.inside(value));
  if (field.type === 'singleUser' || field.type === 'multiUser') {
    const here = [value].flat().flatMap((old) => { const id = people.find(old); if (!id) lose(field.name, old, phrase('Nobody knows who this was'), 'person'); return id ?? []; });
    return validateCell(field, field.type === 'multiUser' ? here : here[0] ?? null);
  }
  if (TEXT.has(field.type) && typeof value === 'string' && value.length > LONGEST_TEXT) {
    lose(field.name, undefined, phrase('This text was too long and is cut'), 'value', 'changed');
    return validateCell(field, value.slice(0, LONGEST_TEXT));
  }
  return validateCell(field, value);
}

/** "Last modified" of the whole record is worked out from the record. Of certain fields it has a cell, because the history stays behind. */
function watched(field: Extract<Field, { type: 'modifiedTime' | 'modifiedBy' }>, value: unknown, people: ArrivingPeople): StoredCell {
  if (!field.options.watchedFieldIds) return null;
  if (field.type === 'modifiedBy') return people.find(value) as StoredCell;
  const at = instantFrom(value);
  if (at === null) throw new AppError('invalidValue', 'Expected a time');
  return new Date(at).toISOString() as StoredCell;
}

function filesIn(value: unknown, lose: (one: unknown, why: Said) => void): ParcelFile[] {
  if (!Array.isArray(value)) { lose(value, phrase('Expected a list of files')); return []; }
  if (value.length > MOST_FILES) lose(value.length, phrase('At most {most} files fit into a cell', { most: String(MOST_FILES) }));
  return value.slice(0, MOST_FILES).flatMap((one: unknown) => {
    const parsed = parcelFileSchema.safeParse(one);
    if (parsed.success) return [parsed.data];
    lose(one, phrase('This is no file of the parcel'));
    return [];
  });
}

/** What the other program showed, as one text. */
function shownText(shown: ParcelRecord['shown'], id: string): string {
  const value = shown && Object.hasOwn(shown, id) ? shown[id] : null;
  return [value].flat(3).filter((one) => typeof one === 'string' || typeof one === 'number' || typeof one === 'boolean').join(', ');
}
/** Times of the last edit, for fields that arrived. null: none. */
export function editTimes(table: ArrivingTable, record: ParcelRecord): string | null {
  const times = Object.entries(record.editedAt ?? {}).flatMap(([id, at]) => { const known = isId('field', id) ? table.fields.get(id) : undefined; return known ? [[known.field.id, new Date(at).toISOString()] as const] : []; });
  return times.length > 0 ? JSON.stringify(Object.fromEntries(times)) : null;
}
