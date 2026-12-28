import type { ResultFormat } from '../model/fields.ts';

/**
 * How numbers and dates look on the screen. `place` is the language and country of whoever reads, like "de-AT".
 * What is stored, exported, calculated or answered by the API comes from `cellText`, the same for everybody.
 */
type DateFormat = Extract<ResultFormat, { type: 'date' }>['options']['format'];

/** Making an `Intl` object is slow, and this runs for thousands of cells. */
const kept = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
/** The server hears of places from everywhere. */ const MOST_KEPT = 500;
function keep<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  const found = kept.get(key) ?? make();
  if (kept.size >= MOST_KEPT) kept.clear();
  kept.set(key, found);
  return found as T;
}
const numbers = (place: string, least: number, most: number): Intl.NumberFormat =>
  keep(`${place} ${least} ${most}`, () => new Intl.NumberFormat(place, { minimumFractionDigits: least, maximumFractionDigits: most }));
const dates = (place: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => keep(`${place} ${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(place, options));

/** Whose signs numbers and dates in words have: "9,180.50" for whoever reads English, wherever they are, and "9.180,50" in German. */
export const wordsPlace = (place: string): string => (/^en(-|$)/i.test(place) ? 'en-US' : place);

interface Signs { decimal: string; money: string; share: string }
const known = new Map<string, Signs>();
/** `money` and `share`: where the sign stands beside the number, with "¤" or "%" for the sign and "0" for the number. */
export function signsIn(place: string): Signs {
  const found = known.get(place) ?? signsOf(wordsPlace(place));
  if (known.size >= MOST_KEPT) known.clear();
  known.set(place, found);
  return found;
}
function signsOf(place: string): Signs {
  const [money, share] = [{ style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }, { style: 'percent' }].map((options) => new Intl.NumberFormat(place, options as Intl.NumberFormatOptions).formatToParts(-1)
    .map(({ type, value }) => (type === 'integer' ? '0' : type === 'currency' ? '¤' : type === 'percentSign' ? '%' : type === 'minusSign' ? '-' : value)).join(''));
  const decimal = new Intl.NumberFormat(place).formatToParts(0.5).find(({ type }) => type === 'decimal')?.value;
  return { decimal: decimal ?? '.', money: money ?? '-¤0', share: share ?? '-0%' };
}
/** `number`: written already, with its own minus. */
const beside = (pattern: string, number: string, sign = ''): string => {
  const isBelow = number.startsWith('-');
  return pattern.replace(/[-0¤]/g, (one) => (one === '-' ? (isBelow ? '-' : '') : one === '0' ? number.slice(isBelow ? 1 : 0) : sign));
};
/** "€9,180.50" and "9.180,50 €" */
export const moneyIn = (place: string, number: string, symbol: string): string => beside(signsIn(place).money, number, symbol);
/** "25%" and "25 %" */
export const shareIn = (place: string, number: string): string => beside(signsIn(place).share, number);
/** Without a minus before a zero that was only rounded to one. */
export const numberIn = (place: string, value: number, least: number, most = least): string => numbers(wordsPlace(place), least, most).format(value).replace(/^-(?=[0.,]*$)/, '');

/** Year, month and day of a value. A day without a time is never moved by the time zone of this computer. */
function partsOf(value: string, zone: string): { year: string; month: string; day: string } | null {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return { year: plain[1] ?? '', month: plain[2] ?? '', day: plain[3] ?? '' };
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  const parts = Object.fromEntries(dates('en-US', { timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at).map(({ type, value: part }) => [type, part]));
  return { year: (parts['year'] ?? '').padStart(4, '0'), month: parts['month'] ?? '', day: parts['day'] ?? '' };
}
export function dayIn(place: string, value: string, format: DateFormat, zone = 'UTC'): string {
  const parts = partsOf(value, zone);
  if (!parts) return value;
  const { year, month, day } = parts;
  switch (format) {
    case 'iso': return `${year}-${month}-${day}`;
    case 'us': return `${Number(month)}/${Number(day)}/${year}`;
    case 'european': return `${Number(day)}/${Number(month)}/${year}`;
    default: {
      const noon = new Date(`${year}-${month}-${day}T12:00:00Z`);
      return format === 'friendly' ? dates(wordsPlace(place), { dateStyle: 'long', timeZone: 'UTC' }).format(noon) : dates(place, { dateStyle: 'medium', timeZone: 'UTC' }).format(noon);
    }
  }
}
export function clockIn(value: string, hour12: boolean, zone: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  const text = dates('en-US', { hour: hour12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: hour12 ? 'h12' : 'h23', timeZone: zone }).format(at);
  return hour12 ? text.replace(/\s/g, '').toLowerCase() : text;
}
