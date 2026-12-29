import { timeZoneSchema } from '@toastable/shared';
import type { ResultFormat, Said } from '@toastable/shared';
import { ONE_ZONE } from '../../zoneNote.ts';
import { at, numberAt, textAt } from '../loose.ts';

type DateFormat = 'iso' | 'local' | 'friendly' | 'us' | 'european';
const DATES: ReadonlySet<string> = new Set<DateFormat>(['iso', 'local', 'friendly', 'us', 'european']);
/** The names are the same in both. */
export const dateFormatOf = (options: unknown): DateFormat => { const name = textAt(options, 'dateFormat', 'name') ?? ''; return DATES.has(name) ? name as DateFormat : 'iso'; };
export const isTwelveHours = (options: unknown): boolean => textAt(options, 'timeFormat', 'name') === '12hour';
/** null: that of whoever looks. */
export function zoneOf(options: unknown): string | null {
  const zone = textAt(options, 'timeZone');
  if (zone === undefined || zone === 'client') return null;
  return zone === 'utc' ? 'UTC' : timeZoneSchema.safeParse(zone).data ?? null;
}
export const zoneNotes = (options: unknown): Said[] => (textAt(options, 'timeZone') === 'client' ? [ONE_ZONE] : []);
export const precisionOf = (options: unknown): number => Math.min(8, Math.max(0, Math.trunc(numberAt(options, 'precision') ?? 0)));
const symbolOf = (options: unknown): string => textAt(options, 'symbol')?.trim().slice(0, 5) || '$';
export const currencyOf = (options: unknown): { precision: number; symbol: string } => ({ precision: precisionOf(options), symbol: symbolOf(options) });
/** Hundredths and thousandths of a second are shown as tenths. */
export const durationOf = (options: unknown): 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S' => {
  const format = textAt(options, 'durationFormat') ?? '';
  return format.startsWith('h:mm:ss.S') ? 'h:mm:ss.S' : format === 'h:mm:ss' ? 'h:mm:ss' : 'h:mm';
};

/** How a result is shown. `result`: the type and options of the field it looks like. */
export function resultFormatOf(result: unknown): ResultFormat | null {
  const options = at(result, 'options');
  switch (textAt(result, 'type')) {
    case 'number': return { type: 'number', options: { precision: precisionOf(options) } };
    case 'currency': return { type: 'currency', options: currencyOf(options) };
    case 'percent': return { type: 'percent', options: { precision: precisionOf(options) } };
    case 'duration': return { type: 'duration', options: { format: durationOf(options) } };
    case 'date': return { type: 'date', options: { format: dateFormatOf(options) } };
    case 'dateTime': return { type: 'dateTime', options: { format: dateFormatOf(options), hour12: isTwelveHours(options) } };
    default: return null;
  }
}
