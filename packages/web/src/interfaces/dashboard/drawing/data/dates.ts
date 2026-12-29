import { locale, t } from '@toastable/shared';
import type { DashboardItem } from '@toastable/shared';
import { dateOf, dayOf } from '../../../../boards/dates/days.ts';
import type { Day } from '../../../../boards/dates/days.ts';
import { dayName, rangeName } from '../../../../boards/dates/names.ts';
import { dayText } from '../../../../fields/format.ts';

type Interval = NonNullable<Extract<DashboardItem, { kind: 'chart' }>['interval']>;
/** One wrong year in one record must not make a chart of half a million days. */
const MOST_DATES = 800;
const STEPS: Readonly<Record<Interval, Temporal.DurationLike>> = { day: { days: 1 }, week: { weeks: 1 }, month: { months: 1 }, quarter: { months: 3 }, year: { years: 1 } };

/** The day that a group begins with. The server has worked it out in the time zone of the field. null: the group is no date. */
export function dayOfKey(key: string | number | boolean | null, timeZone: string): Day | null {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(key)) return null;
  try { return dayOf(dayText(key, 'iso', timeZone)); } catch { return null; }
}
/** Every period from the first to the last. null: they are too many, or the days are not where periods of this length begin. */
export function periods(days: readonly Day[], interval: Interval): Day[] | null {
  const [first, last] = [Math.min(...days), Math.max(...days)];
  const all: Day[] = [];
  const [start, step] = [dateOf(first), Temporal.Duration.from(STEPS[interval])];
  for (let day = first, count = 1; day <= last; count += 1) {
    if (all.length === MOST_DATES) return null;
    all.push(day);
    day = dayOf(start.add({ days: step.days * count, weeks: step.weeks * count, months: step.months * count, years: step.years * count }));
  }
  const known = new Set(all);
  return days.every((day) => known.has(day)) ? all : null;
}
const quarterOf = (day: Day): string => t('Q{quarter} {year}', { quarter: Math.ceil(dateOf(day).month / 3), year: String(dateOf(day).year) });
export function periodName(day: Day, interval: Interval): string {
  switch (interval) {
    case 'day': return dayName(day, 'whole');
    case 'week': return rangeName(day, day + 6);
    case 'month': return dayName(day, 'month');
    case 'quarter': return quarterOf(day);
    case 'year': return String(dateOf(day).year);
  }
}
const month = new Intl.DateTimeFormat(locale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });
/** Below an axis. `isOneYear`: all days are in the same year, so it isn't said each time. */
export function periodShort(day: Day, interval: Interval, isOneYear: boolean): string {
  if (interval === 'month') return month.format(new Date(`${dateOf(day).toString()}T12:00:00Z`));
  return interval === 'day' || interval === 'week' ? dayName(day, isOneYear ? 'dayAndMonth' : 'short') : periodName(day, interval);
}
