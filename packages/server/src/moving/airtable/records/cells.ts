import { phrase } from '@sharetable/shared';
import type { Id, ParcelRecord } from '@sharetable/shared';
import type { RecordThere } from '../api.ts';
import type { PlannedField } from '../fields/planned.ts';
import { idFor } from '../ids.ts';
import { at, numberAt, textAt } from '../loose.ts';
import type { People } from './people.ts';
import { plainOf, textOf } from './plain.ts';

/** A file that a cell has there. `id`: the same as long as the file is the same. */
export interface FileThere { id: string; address: string; filename: string; /** Bytes, as Airtable says. */ size: number }
export interface ReadRecord {
  record: ParcelRecord; /** By field. They are put into the cells once they are here. */ files: Map<Id<'field'>, FileThere[]>;
  /** What the record has there, also if it doesn't come along. A link with two sides counts on one. */ there: { files: number; links: number };
}
export type Lose = (field: PlannedField, value: unknown, why: string, what?: 'value' | 'file' | 'person') => void;

/** One record of Airtable for the parcel. An empty cell isn't there at all, and a box that isn't ticked neither. */
export function readRecord(there: RecordThere, fields: readonly PlannedField[], { people, readAt, lose }: { people: People; readAt: string; lose: Lose }): ReadRecord {
  const [cells, shown, files]: [Record<string, unknown>, Record<string, unknown>, ReadRecord['files']] = [{}, {}, new Map()];
  const counted = { files: 0, links: 0 };
  const record: ParcelRecord = { id: idFor('record', there.id), createdAt: instantOf(there.createdTime) ?? readAt, createdBy: null, modifiedBy: null, cells };
  for (const one of fields) {
    const value = at(there.fields, one.there.id);
    if (value === undefined || value === null) continue;
    const { id } = one.field;
    const { reads } = one;
    if (Array.isArray(value)) { if (reads.how === 'files') counted.files += value.length; else if (one.there.type === 'multipleRecordLinks' && !isOtherSide(one)) counted.links += value.length; }
    const wrong = (): void => { lose(one, value, phrase('This value has another form than its field')); };
    switch (reads.how) {
      case 'nothing': break;
      case 'result': if (one.field.compare) shown[id] = plainOf(value); break;
      case 'asText': { const text = textOf(value); if (text !== '') cells[id] = text; break; }
      case 'text': if (typeof value === 'string') cells[id] = value; else wrong(); break;
      case 'number': if (typeof value === 'number') cells[id] = value; else wrong(); break;
      case 'box': if (typeof value !== 'boolean') wrong(); else if (value) cells[id] = true; break;
      case 'day': if (typeof value === 'string') cells[id] = value.slice(0, 10); else wrong(); break;
      case 'time': { const time = instantOf(value); if (time) cells[id] = time; else wrong(); break; }
      case 'choices': {
        const found = [value].flat().flatMap((name) => {
          const option = typeof name === 'string' ? reads.ids.get(name) : undefined;
          if (!option) lose(one, name, phrase('This option is not among those of the field'));
          return option ?? [];
        });
        if (found.length > 0) cells[id] = reads.many ? found : found[0];
        break;
      }
      case 'people': {
        const found = [value].flat().flatMap((person) => { const user = people.find(person); if (!user) lose(one, person, phrase('Nobody can say who this was'), 'person'); return user ?? []; });
        if (found.length > 0) cells[id] = reads.many ? found : found[0];
        break;
      }
      case 'links': if (Array.isArray(value)) cells[id] = linkedIn(value); else wrong(); break;
      case 'files': if (Array.isArray(value)) files.set(id, value.flatMap((file) => fileIn(file) ?? (lose(one, file, phrase('The description of this file can’t be read'), 'file'), []))); else wrong(); break;
      case 'recordNumber': if (typeof value === 'number' && Number.isInteger(value) && value > 0) record.number = value; else wrong(); break;
      case 'madeBy': record.createdBy = people.find(value); break;
      case 'changedAt': { const time = instantOf(value); if (!time) wrong(); else if (reads.isWatched) cells[id] = time; else record.modifiedAt = time; break; }
      case 'changedBy': { const user = people.find(value); if (reads.isWatched) { if (user) cells[id] = user; } else record.modifiedBy = user; break; }
    }
  }
  // Also without a single result: Airtable leaves out what is empty, and an empty one is compared, too.
  if (fields.some(({ field }) => field.compare)) record.shown = shown;
  return { record, files, there: counted };
}
const isOtherSide = ({ field }: PlannedField): boolean => textAt(field.options, 'side') === 'to';
/** By their IDs here. */
const linkedIn = (value: unknown): Id<'record'>[] => [value].flat(5).flatMap((linked) => { const to = typeof linked === 'string' ? linked : textAt(linked, 'id'); return to === undefined ? [] : [idFor('record', to)]; });
function fileIn(value: unknown): FileThere | null {
  const [id, address] = [textAt(value, 'id'), textAt(value, 'url')];
  return id === undefined || address === undefined ? null : { id, address, filename: textAt(value, 'filename')?.slice(0, 1000) || 'file', size: numberAt(value, 'size') ?? 0 };
}
/** The files of one cell, for asking once more for their addresses. */
export const filesOf = (there: RecordThere | null, fieldId: string): FileThere[] => { const value = at(there?.fields, fieldId); return Array.isArray(value) ? value.flatMap((one) => fileIn(one) ?? []) : []; };

/** In the form that a parcel takes, or null. */
export function instantOf(value: unknown): string | null {
  const time = typeof value === 'string' && value.length < 40 ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(time)) return null;
  const text = new Date(time).toISOString();
  return /^\d{4}-/.test(text) ? text : null;
}
