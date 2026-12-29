import type { StoredCell } from '../model/cells.ts';
import type { Field } from '../model/fields.ts';
import { fixed, percentOf } from '../model/numbers.ts';
import { isCellError, isEmptyCell, itemsOf, lookOf } from './cells.ts';
import type { CellContext } from './cells.ts';
import { dayOf, zoned } from './days.ts';
import { zoneOf } from './zones.ts';

type DateFormat = Extract<Field, { type: 'date' }>['options']['format'];
/** Making a formatter costs far more than using it, and a search formats every date of a table. */
const friendly = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

function dayText(day: string, format: DateFormat): string {
  const [year = '', month = '', date = ''] = day.split('-');
  if (format === 'us') return `${Number(month)}/${Number(date)}/${year}`;
  if (format === 'european') return `${Number(date)}/${Number(month)}/${year}`;
  // A formula can calculate a day so far away that it has no such text.
  if (format === 'friendly' && !Number.isNaN(Date.parse(day))) return friendly.format(Date.parse(day));
  // "local" is the reader's own format. Only the browser knows it, so everywhere else it is the clear one.
  return day;
}
function timeText(iso: string, zone: string, format: DateFormat, hour12: boolean): string {
  const at = zoned(Date.parse(iso), zone);
  const time = hour12 ? `${at.hour % 12 || 12}:${pad(at.minute)}${at.hour < 12 ? 'am' : 'pm'}` : `${pad(at.hour)}:${pad(at.minute)}`;
  return `${dayText(at.toPlainDate().toString(), format)} ${time}`;
}
export function durationText(seconds: number, format: 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S'): string {
  const unit = format === 'h:mm' ? 60 : format === 'h:mm:ss' ? 1 : 0.1;
  const rounded = Math.round(Math.abs(seconds) / unit);
  const perMinute = Math.round(60 / unit);
  const minutes = Math.floor(rounded / perMinute);
  const rest = rounded % perMinute;
  const tail = format === 'h:mm' ? '' : format === 'h:mm:ss' ? `:${pad(rest)}` : `:${pad(Math.floor(rest / 10))}.${rest % 10}`;
  return `${seconds < 0 && rounded > 0 ? '-' : ''}${Math.floor(minutes / 60)}:${pad(minutes % 60)}${tail}`;
}

/** One value as people read it. `field` is never a lookup here. */
function valueText(field: Field, value: string | number | boolean, context: CellContext): string {
  switch (field.type) {
    case 'number': return fixed(Number(value), field.options.precision);
    case 'currency': return `${Number(value) < 0 ? '-' : ''}${field.options.symbol}${fixed(Math.abs(Number(value)), field.options.precision)}`;
    case 'percent': return `${fixed(percentOf(Number(value)), field.options.precision)}%`;
    case 'duration': return durationText(Number(value), field.options.format);
    case 'checkbox': return value ? 'checked' : '';
    case 'singleSelect': case 'multiSelect': return field.options.options.find((option) => option.id === value)?.name ?? '';
    case 'singleUser': case 'multiUser': case 'createdBy': case 'modifiedBy': return context.user(value as `usr${string}`)?.name ?? '';
    case 'link': return context.linkName(value as `rec${string}`);
    case 'attachment': return context.file(value as `att${string}`)?.filename ?? '';
    // Nobody reads the address on it.
    case 'button': return '';
    case 'date': return dayText(String(value), field.options.format);
    case 'dateTime': return timeText(String(value), zoneOf(field, context), field.options.format, field.options.hour12);
    case 'createdTime': case 'modifiedTime':
      return field.options.withTime ? timeText(String(value), zoneOf(field, context), 'iso', false) : dayOf(Date.parse(String(value)), zoneOf(field, context));
    case 'formula': case 'rollup':
      if (field.options.result === 'dateTime' && typeof value === 'string') return timeText(value, field.options.timeZone, 'iso', false);
      return typeof value === 'boolean' ? (value ? 'checked' : '') : String(value);
    default: return String(value);
  }
}

/** The cell as text: for search, record names, CSV, getCellValueAsString and text in automations. */
export function cellText(field: Field, cell: StoredCell, context: CellContext): string {
  if (isEmptyCell(cell)) return '';
  if (isCellError(cell)) return '#ERROR';
  const shown = lookOf(field, context);
  if (!shown) return '';
  if (typeof cell !== 'object') return valueText(shown, cell, context);
  return itemsOf(field, cell).map((value) => valueText(shown, value, context)).join(', ');
}

const [DIGITS, DAY] = ['0123456789', '0123456789-+/'];
/** All signs that values of this field can have as text, in lower case. null: any. */
function signsOf(shown: Field): string | null {
  switch (shown.type) {
    case 'number': case 'percent': case 'rating': case 'count': case 'autonumber': return `${DIGITS}.-+e%`;
    case 'currency': return `${DIGITS}.-+e${shown.options.symbol.toLowerCase()}`;
    case 'duration': return `${DIGITS}.-+e:`;
    case 'checkbox': return 'checked';
    case 'button': return '';
    case 'date': return shown.options.format === 'friendly' ? null : DAY;
    case 'dateTime': return shown.options.format === 'friendly' ? null : `${DAY} :.apm`;
    case 'createdTime': case 'modifiedTime': return `${DAY} :.`;
    case 'formula': case 'rollup': return { number: `${DIGITS}.-+e`, date: DAY, dateTime: `${DAY} :.apm`, checkbox: 'checked', text: null, list: null }[shown.options.result];
    default: return null;
  }
}
/** Whether any cell of this field can have this text in it, which is in lower case. A search for a word need not write out every date and number of a table. */
export function mayContain(field: Field, text: string, context: Pick<CellContext, 'field'>): boolean {
  const shown = lookOf(field, context);
  const signs = shown ? signsOf(shown) : '';
  // What stands between the values of a list, and in the place of a result that went wrong.
  return signs === null || [...text].every((sign) => `${signs}, #error`.includes(sign));
}
