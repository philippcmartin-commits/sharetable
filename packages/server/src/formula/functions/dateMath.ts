import type { FormulaEnv, FormulaValue } from '../values.ts';
import { FormulaDate, FormulaError, flatten, instantOf, toDate } from '../values.ts';
import { startOfDay, zoned } from '../../time/zones.ts';

/** The units DATEADD and DATETIME_DIFF take. Sub-day units are exact time; days and larger use the wall clock. */
export type DateUnit = 'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'quarters' | 'years';

const SHORT: Readonly<Record<string, DateUnit>> = {
  ms: 'milliseconds', s: 'seconds', m: 'minutes', h: 'hours', d: 'days', w: 'weeks', M: 'months', Q: 'quarters', y: 'years',
};
const SINGULAR: Readonly<Record<string, DateUnit>> = {
  millisecond: 'milliseconds', second: 'seconds', minute: 'minutes', hour: 'hours',
  day: 'days', week: 'weeks', month: 'months', quarter: 'quarters', year: 'years',
};
export const dateUnitOf = (text: string): DateUnit | null => {
  const t = text.trim();
  const short = SHORT[t] ?? SHORT[t.toLowerCase()] ?? null;
  if (short !== null) return short;
  const lower = t.toLowerCase();
  return SINGULAR[lower.endsWith('s') ? lower.slice(0, -1) : lower] ?? null;
};

/** The zone a date's parts are read in. */
export const zoneOf = (date: FormulaDate, env: FormulaEnv): string => date.zone ?? env.timeZone;
/** The wall date of a FormulaDate: UTC for a day without a time, its zone for an instant. */
export const plainOf = (date: FormulaDate, env: FormulaEnv): Temporal.PlainDate =>
  zoned(date.ms, date.hasTime ? zoneOf(date, env) : 'UTC').toPlainDate();
const wallTimeOf = (date: FormulaDate, env: FormulaEnv): Temporal.PlainTime =>
  date.hasTime ? zoned(date.ms, zoneOf(date, env)).toPlainTime() : new Temporal.PlainTime(0);
const exactMs = (unit: DateUnit): number =>
  unit === 'milliseconds' ? 1 : unit === 'seconds' ? 1000 : unit === 'minutes' ? 60_000 : 3_600_000;

export const addToDate = (date: FormulaDate, count: number, unit: DateUnit, env: FormulaEnv): FormulaDate => {
  if (!Number.isFinite(count)) throw new FormulaError('NAN', 'A number is needed');
  const n = Math.trunc(count);
  const show = { zone: date.zone, locale: date.locale };
  if (unit === 'milliseconds' || unit === 'seconds' || unit === 'minutes' || unit === 'hours') {
    // Exact time: a day without a time starts at midnight in its zone.
    const at = date.hasTime ? date.ms : startOfDay(plainOf(date, env).toString(), zoneOf(date, env));
    return new FormulaDate(at + n * exactMs(unit), true, show);
  }
  // Wall clock: add to the calendar day, then keep the time of day as it reads.
  const change = unit === 'days' ? { days: n } : unit === 'weeks' ? { days: n * 7 }
    : unit === 'months' ? { months: n } : unit === 'quarters' ? { months: n * 3 } : { years: n };
  try {
    const wall = plainOf(date, env).add(change);
    if (!date.hasTime) return new FormulaDate(wall.toZonedDateTime('UTC').epochMilliseconds, false, show);
    return new FormulaDate(wall.toZonedDateTime({ timeZone: zoneOf(date, env), plainTime: wallTimeOf(date, env) }).epochMilliseconds, true, show);
  } catch (error) {
    if (error instanceof FormulaError) throw error;
    throw new FormulaError('ERROR', 'This date is out of range');
  }
};

/** a minus b in the unit, cut towards zero. Days and larger count on the wall clock, so months clamp like Temporal. */
export const diffDates = (a: FormulaDate, b: FormulaDate, unit: DateUnit, env: FormulaEnv): number => {
  if (unit === 'milliseconds' || unit === 'seconds' || unit === 'minutes' || unit === 'hours')
    return Math.trunc((instantOf(a, env) - instantOf(b, env)) / exactMs(unit));
  const pa = plainOf(a, env);
  const pb = plainOf(b, env);
  const cmp = Temporal.PlainTime.compare(wallTimeOf(a, env), wallTimeOf(b, env));
  if (unit === 'days' || unit === 'weeks') {
    let days = pb.until(pa, { largestUnit: 'day' }).days;
    if (days > 0 && cmp < 0) days -= 1;
    if (days < 0 && cmp > 0) days += 1;
    return unit === 'weeks' ? Math.trunc(days / 7) : days;
  }
  let months = pb.until(pa, { largestUnit: 'month' }).months;
  if (pb.add({ months }).until(pa, { largestUnit: 'day' }).days === 0) {
    if (months > 0 && cmp < 0) months -= 1;
    if (months < 0 && cmp > 0) months += 1;
  }
  if (unit === 'months') return months;
  return Math.trunc(months / (unit === 'years' ? 12 : 3));
};

/** Week 1 contains 1 January, weeks begin on startDay: 0 is Sunday, 1 is Monday. */
export const weekNumOf = (date: FormulaDate, startDay: number, env: FormulaEnv): number => {
  const p = plainOf(date, env);
  const jan1 = Temporal.PlainDate.from({ year: p.year, month: 1, day: 1 });
  const back = (jan1.dayOfWeek - (startDay === 0 ? 7 : 1) + 7) % 7;
  return Math.floor((jan1.until(p, { largestUnit: 'day' }).days + back) / 7) + 1;
};

const EPOCH = Temporal.PlainDate.from('1970-01-01');
const epochDayOf = (day: Temporal.PlainDate): number => EPOCH.until(day, { largestUnit: 'day' }).days;
const dayOfEpoch = (day: number): Temporal.PlainDate => EPOCH.add({ days: day });
/** 0 is Monday, 6 is Sunday, as for 1 January 1970 being a Thursday. */
const weekdayIndex = (day: number): number => (((day + 3) % 7) + 7) % 7;
const isWeekend = (day: number): boolean => weekdayIndex(day) >= 5;
const indexOf = (days: readonly number[], value: number): number => {
  let lo = 0;
  let hi = days.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (days[mid]! < value) lo = mid + 1; else hi = mid;
  }
  return lo;
};
const hasDay = (days: readonly number[], value: number): boolean => {
  const i = indexOf(days, value);
  return i < days.length && days[i] === value;
};
/** Holiday days as epoch days, from an ISO day text with commas or a list of days. */
const holidayDays = (holidays: FormulaValue | null, env: FormulaEnv): number[] => {
  if (holidays === null || holidays === '') return [];
  const days = new Set<number>();
  for (const item of flatten([holidays])) {
    if (typeof item !== 'string') {
      const date = toDate(item);
      if (date !== null) days.add(epochDayOf(plainOf(date, env)));
      continue;
    }
    for (const part of item.split(',')) {
      const t = part.trim();
      if (t === '') continue;
      const date = toDate(t);
      if (date !== null) days.add(epochDayOf(plainOf(date, env)));
    }
  }
  return [...days].sort((x, y) => x - y);
};
/** Weekday holidays in (lo, hi] for forward, [lo, hi) for backward. */
const holidaysIn = (days: readonly number[], lo: number, hi: number, forward: boolean): number => {
  let i = indexOf(days, forward ? lo + 1 : lo);
  let count = 0;
  while (i < days.length && (forward ? days[i]! <= hi : days[i]! < hi)) {
    if (!isWeekend(days[i]!)) count++;
    i++;
  }
  return count;
};
/** The day n working days after (or before, when negative) a day. Full weeks jump, so a million days is fast. */
const addWeekdays = (day: number, n: number): number => {
  if (n === 0) return day;
  const forward = n > 0;
  const want = Math.abs(n);
  const start = weekdayIndex(day);
  const work = (span: number): number => {
    const tail = span % 7;
    let weekends = ((span - tail) / 7) * 2;
    for (let i = 1; i <= tail; i++) {
      const w = forward ? (start + i) % 7 : (((start - tail - 1 + i) % 7) + 7) % 7;
      if (w >= 5) weekends++;
    }
    return span - weekends;
  };
  let lo = want;
  let hi = want + 2 * Math.ceil(want / 5) + 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (work(mid) >= want) hi = mid; else lo = mid + 1;
  }
  return day + (forward ? lo : -lo);
};

export const workdayAdd = (date: FormulaDate, days: number, holidays: FormulaValue | null, env: FormulaEnv): FormulaDate => {
  if (!Number.isFinite(days)) throw new FormulaError('NAN', 'A number is needed');
  if (Math.abs(days) > 100_000_000) throw new FormulaError('ERROR', 'This date is out of range');
  const n = Math.trunc(days);
  const hols = holidayDays(holidays, env);
  const day0 = epochDayOf(plainOf(date, env));
  let day = addWeekdays(day0, n);
  const hit = holidaysIn(hols, day0, day, n >= 0);
  if (hit > 0) {
    const step = n >= 0 ? 1 : -1;
    for (let i = 0; i < hit; i++) {
      day += step;
      while (isWeekend(day) || hasDay(hols, day)) day += step;
    }
  }
  try {
    return new FormulaDate(dayOfEpoch(day).toZonedDateTime('UTC').epochMilliseconds, false, { zone: date.zone, locale: date.locale });
  } catch {
    throw new FormulaError('ERROR', 'This date is out of range');
  }
};

/** Working days from a to b, both included; negative when b lies before a. */
export const workdayDiff = (a: FormulaDate, b: FormulaDate, holidays: FormulaValue | null, env: FormulaEnv): number => {
  const hols = holidayDays(holidays, env);
  const d0 = epochDayOf(plainOf(a, env));
  const d1 = epochDayOf(plainOf(b, env));
  if (d0 === d1) return isWeekend(d0) || hasDay(hols, d0) ? 0 : 1;
  const lo = Math.min(d0, d1);
  const hi = Math.max(d0, d1);
  const total = hi - lo + 1;
  let work = total - Math.floor(total / 7) * 2;
  for (let i = 0; i < total % 7; i++) if (isWeekend(lo + i)) work--;
  let i = indexOf(hols, lo);
  while (i < hols.length && hols[i]! <= hi) {
    if (!isWeekend(hols[i]!)) work--;
    i++;
  }
  return d0 < d1 ? work : -work;
};
