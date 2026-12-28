import { durationText, fixed, percentOf } from '@sharetable/shared';
import type { CellError, CellLook, FrameField, ReadAttachment, ReadCell, ReadLink, ReadLookup, ReadSelect, ReadUser, Scalar } from '@sharetable/shared';

/** One value of a cell. Selects, people, records and files are objects. */
export type Item = Scalar | CellError | ReadSelect | ReadUser | ReadLink | ReadAttachment;
export const isCellError = (item: unknown): item is CellError => typeof item === 'object' && item !== null && 'error' in item;
const isLookup = (item: unknown): item is ReadLookup => typeof item === 'object' && item !== null && 'linkedRecordId' in item;
/** Everything in a cell as a flat list, also what lookups of lookups found. Nothing for an empty cell. */
export function itemsOf(value: ReadCell | undefined): Item[] {
  if (value === null || value === undefined || value === '' || value === false) return [];
  if (!Array.isArray(value)) return [value as Item];
  return (value as readonly (Item | ReadLookup)[]).flatMap((item) => (isLookup(item) ? itemsOf(item.value) : [item]));
}

type DateFormat = Extract<CellLook, { as: 'dateTime' }>['format'];
const part = (moment: Date, timeZone: string, options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat('en-CA', { timeZone, ...options }).format(moment);
/** `day`: YYYY-MM-DD. */
function dayText(day: string, format: DateFormat): string {
  const [year = '', month = '', date = ''] = day.split('-');
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return day;
  switch (format) {
    case 'iso': return day;
    case 'us': return `${Number(month)}/${Number(date)}/${year}`;
    case 'european': return `${Number(date)}/${Number(month)}/${year}`;
    case 'friendly': return new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(at);
    case 'local': return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC' }).format(at);
  }
}
const dayIn = (moment: Date, timeZone: string): string => part(moment, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' });

function scalarText(look: CellLook, value: Scalar): string {
  switch (look.as) {
    case 'number': return look.precision === null ? String(value) : fixed(Number(value), look.precision);
    case 'currency': return `${Number(value) < 0 ? '-' : ''}${look.symbol}${fixed(Math.abs(Number(value)), look.precision)}`;
    case 'percent': return `${fixed(percentOf(Number(value)), look.precision)}%`;
    case 'duration': return durationText(Number(value), look.format);
    case 'checkbox': return value === true ? '✓' : '';
    case 'date': case 'dateTime': {
      const moment = new Date(String(value));
      if (Number.isNaN(moment.getTime())) return String(value);
      if (look.as === 'date') return dayText(look.timeZone === undefined ? String(value).slice(0, 10) : dayIn(moment, look.timeZone), look.format);
      const time = new Intl.DateTimeFormat('en-US', { hour: look.hour12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: look.hour12 ? 'h12' : 'h23', timeZone: look.timeZone }).format(moment);
      return `${dayText(dayIn(moment, look.timeZone), look.format)} ${look.hour12 ? time.replace(/\s/g, '').toLowerCase() : time}`;
    }
    default: return typeof value === 'boolean' ? (value ? '✓' : '') : String(value);
  }
}
export function itemText(look: CellLook, item: Item): string {
  if (typeof item !== 'object') return scalarText(look, item);
  if (isCellError(item)) return '#ERROR';
  return 'filename' in item ? item.filename : item.name;
}
/** A value as people read it, for sorting, comparing or a title. */
export const textOf = (field: Pick<FrameField, 'look'>, value: ReadCell | undefined): string => itemsOf(value).map((item) => itemText(field.look, item)).join(', ');
