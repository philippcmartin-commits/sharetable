import { locale } from '@sharetable/shared';
import { dateOf } from './days.ts';
import type { Day } from './days.ts';

/** Days in words, as the language of the app writes them. */
const kinds = {
  /** Friday, 3 April 2026 */ whole: { dateStyle: 'full' }, /** 3 Apr 2026 */ short: { dateStyle: 'medium' }, month: { month: 'long', year: 'numeric' }, 
  weekday: { weekday: 'short' }, weekdayWhole: { weekday: 'long' }, dayAndMonth: { day: 'numeric', month: 'short' },
  weekdayAndDay: { weekday: 'short', day: 'numeric' }, monthLong: { month: 'long' }, year: { year: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
const kept = new Map<string, Intl.DateTimeFormat>();
function formatOf(kind: keyof typeof kinds): Intl.DateTimeFormat {
  const format = kept.get(kind) ?? new Intl.DateTimeFormat(locale(), { ...kinds[kind], timeZone: 'UTC' });
  kept.set(kind, format);
  return format;
}
const noonOf = (day: Day): Date => new Date(`${dateOf(day).toString()}T12:00:00Z`);
/** A calendar names the same days again and again, and each name takes a while to make. */
const names = new Map<string, string>();
export function dayName(day: Day, kind: keyof typeof kinds): string {
  const key = `${kind} ${day}`;
  const name = names.get(key) ?? formatOf(kind).format(noonOf(day));
  if (names.size > 20_000) names.clear();
  names.set(key, name);
  return name;
}
/** "30 March – 5 April 2026", without saying the same month twice. */
export const rangeName = (first: Day, last: Day): string => formatOf('short').formatRange(noonOf(first), noonOf(last));
