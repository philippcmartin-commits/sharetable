import type { FormulaEnv, FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';
import { FormulaDate, FormulaError, instantOf, isBlank, toDate, toNumber, toText } from '../values.ts';
import { dayOf, startOfDay, zoned } from '../../time/zones.ts';
import type { DateUnit } from './dateMath.ts';
import { addToDate, dateUnitOf, diffDates, plainOf, weekNumOf, workdayAdd, workdayDiff, zoneOf } from './dateMath.ts';
import { formatDate, knownLocale, parseDate } from './dateFormat.ts';

const two = (n: number): string => String(n).padStart(2, '0');
const wallTimeOf = (date: FormulaDate, env: FormulaEnv): Temporal.PlainTime =>
  date.hasTime ? zoned(date.ms, zoneOf(date, env)).toPlainTime() : new Temporal.PlainTime(0);
/** The start day of WEEKDAY and WEEKNUM: 0 is Sunday, 1 is Monday. */
const startOfWeek = (value: FormulaValue): 0 | 1 => {
  const t = toText(value ?? null).trim().toLowerCase();
  if (t === '' || t === 'sunday') return 0;
  if (t === 'monday') return 1;
  throw new FormulaError('ERROR', 'The start day must be Sunday or Monday');
};
const part = (name: string, help: string, pick: (p: Temporal.PlainDate, t: Temporal.PlainTime) => number): FormulaFunction => ({
  name, minArgs: 1, maxArgs: 1, result: 'number',
  run: ([value], env) => { const date = toDate(value ?? null); return date === null ? null : pick(plainOf(date, env), wallTimeOf(date, env)); },
  usage: `${name}(date)`, help,
});
const compare = (a: FormulaValue, b: FormulaValue, env: FormulaEnv): number | null => {
  const first = toDate(a);
  const second = toDate(b);
  if (first === null || second === null) return null;
  const x = instantOf(first, env);
  const y = instantOf(second, env);
  return x > y ? 1 : x < y ? -1 : 0;
};
/** Two dates with the same key lie in the same unit. A week starts on Sunday, as in WEEKNUM. */
const bucket = (date: FormulaDate, env: FormulaEnv, unit: DateUnit): string => {
  const at = zoned(instantOf(date, env), env.timeZone);
  const day = at.toPlainDate();
  switch (unit) {
    case 'years': return String(day.year);
    case 'quarters': return `${day.year}-${Math.floor((day.month - 1) / 3)}`;
    case 'months': return `${day.year}-${day.month}`;
    case 'weeks': return day.subtract({ days: day.dayOfWeek % 7 }).toString();
    case 'days': return day.toString();
    // With the offset, because one hour comes twice when the clocks go back.
    default: return at.round({ smallestUnit: unit, roundingMode: 'floor' }).toString();
  }
};
/** FROMNOW and TONOW: the distance as text, in the largest unit that is at least one. */
const distance = (value: FormulaValue, env: FormulaEnv): string | null => {
  const date = toDate(value);
  if (date === null) return null;
  const first = zoned(Math.min(instantOf(date, env), env.nowMs), env.timeZone);
  const second = zoned(Math.max(instantOf(date, env), env.nowMs), env.timeZone);
  let d = second.since(first, { largestUnit: 'year' });
  if ((d.years ?? 0) >= 1) return `${d.years} ${d.years === 1 ? 'year' : 'years'}`;
  d = second.since(first, { largestUnit: 'month' });
  if ((d.months ?? 0) >= 1) return `${d.months} ${d.months === 1 ? 'month' : 'months'}`;
  d = second.since(first, { largestUnit: 'day' });
  if ((d.days ?? 0) >= 1) return `${d.days} ${d.days === 1 ? 'day' : 'days'}`;
  d = second.since(first, { largestUnit: 'hour' });
  if ((d.hours ?? 0) >= 1) return `${d.hours} ${d.hours === 1 ? 'hour' : 'hours'}`;
  d = second.since(first, { largestUnit: 'minute' });
  if ((d.minutes ?? 0) >= 1) return `${d.minutes} ${d.minutes === 1 ? 'minute' : 'minutes'}`;
  d = second.since(first, { largestUnit: 'second' });
  return `${d.seconds ?? 0} ${(d.seconds ?? 0) === 1 ? 'second' : 'seconds'}`;
};

export const dateFunctions: readonly FormulaFunction[] = [
  {
    name: 'TODAY', minArgs: 0, maxArgs: 0, result: 'date', clock: 'day',
    run: (_args, env) => new FormulaDate(startOfDay(dayOf(env.nowMs, env.timeZone), 'UTC'), false),
    usage: 'TODAY()', help: 'The current day in the time zone of the table.',
  },
  {
    name: 'NOW', minArgs: 0, maxArgs: 0, result: 'dateTime', clock: 'now',
    run: (_args, env) => new FormulaDate(env.nowMs, true),
    usage: 'NOW()', help: 'The current moment.',
  },
  part('YEAR', 'The year of a date.', (p) => p.year),
  part('MONTH', 'The month of a date, 1 to 12.', (p) => p.month),
  part('DAY', 'The day of the month of a date.', (p) => p.day),
  part('HOUR', 'The hour of a date, 0 to 23.', (_p, t) => t.hour),
  part('MINUTE', 'The minute of a date.', (_p, t) => t.minute),
  part('SECOND', 'The second of a date.', (_p, t) => t.second),
  {
    name: 'WEEKDAY', minArgs: 1, maxArgs: 2, result: 'number',
    run: ([value, start], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      return (plainOf(date, env).dayOfWeek + (startOfWeek(start ?? null) === 0 ? 0 : 6)) % 7;
    },
    usage: 'WEEKDAY(date, startDay)', help: 'The day of the week, 0 for the start day.',
  },
  {
    name: 'WEEKNUM', minArgs: 1, maxArgs: 2, result: 'number',
    run: ([value, start], env) => { const date = toDate(value ?? null); return date === null ? null : weekNumOf(date, startOfWeek(start ?? null), env); },
    usage: 'WEEKNUM(date, startDay)', help: 'The week of the year that contains the date.',
  },
  {
    name: 'DATEADD', minArgs: 3, maxArgs: 3, result: 'dateTime',
    run: ([value, count, unit], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      const u = dateUnitOf(toText(unit ?? null));
      if (u === null) throw new FormulaError('ERROR', 'This unit is not known');
      return addToDate(date, toNumber(count ?? null), u, env);
    },
    usage: 'DATEADD(date, count, unit)', help: 'A date moved by a number of units.',
  },
  {
    name: 'DATETIME_DIFF', minArgs: 2, maxArgs: 3, result: 'number',
    run: ([a, b, unit], env) => {
      const first = toDate(a ?? null);
      const second = toDate(b ?? null);
      if (first === null || second === null) return null;
      const text = toText(unit ?? null);
      const u = dateUnitOf(text === '' ? 'seconds' : text);
      if (u === null) throw new FormulaError('ERROR', 'This unit is not known');
      return diffDates(first, second, u, env);
    },
    usage: 'DATETIME_DIFF(a, b, unit)', help: 'The time from the second date to the first one.',
  },
  {
    name: 'WORKDAY', minArgs: 2, maxArgs: 3, result: 'date',
    run: ([value, days, holidays], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      return workdayAdd(date, toNumber(days ?? null), holidays ?? null, env);
    },
    usage: 'WORKDAY(start, days, holidays)', help: 'The day a number of working days after a date.',
  },
  {
    name: 'WORKDAY_DIFF', minArgs: 2, maxArgs: 3, result: 'number',
    run: ([a, b, holidays], env) => {
      const first = toDate(a ?? null);
      const second = toDate(b ?? null);
      if (first === null || second === null) return null;
      return workdayDiff(first, second, holidays ?? null, env);
    },
    usage: 'WORKDAY_DIFF(start, end, holidays)', help: 'Working days from the first date to the second one, both included.',
  },
  {
    name: 'IS_AFTER', minArgs: 2, maxArgs: 2, result: 'checkbox',
    run: ([a, b], env) => { const c = compare(a ?? null, b ?? null, env); return c !== null && c > 0; },
    usage: 'IS_AFTER(a, b)', help: 'Whether the first date is later than the second one.',
  },
  {
    name: 'IS_BEFORE', minArgs: 2, maxArgs: 2, result: 'checkbox',
    run: ([a, b], env) => { const c = compare(a ?? null, b ?? null, env); return c !== null && c < 0; },
    usage: 'IS_BEFORE(a, b)', help: 'Whether the first date is earlier than the second one.',
  },
  {
    name: 'IS_SAME', minArgs: 2, maxArgs: 3, result: 'checkbox',
    run: ([a, b, unit], env) => {
      const first = toDate(a ?? null);
      const second = toDate(b ?? null);
      if (first === null || second === null) return false;
      if (isBlank(unit ?? null)) return instantOf(first, env) === instantOf(second, env);
      const known = dateUnitOf(toText(unit ?? null));
      if (known === null) throw new FormulaError('ERROR', 'This unit is not known');
      return bucket(first, env, known) === bucket(second, env, known);
    },
    usage: 'IS_SAME(a, b, unit)', help: 'Whether two dates are the same moment, or lie in the same unit.',
  },
  {
    name: 'DATESTR', minArgs: 1, maxArgs: 1, result: 'text',
    run: ([value], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      return date.hasTime ? dayOf(date.ms, zoneOf(date, env)) : zoned(date.ms, 'UTC').toPlainDate().toString();
    },
    usage: 'DATESTR(date)', help: 'A date as text like 2026-12-25.',
  },
  {
    name: 'TIMESTR', minArgs: 1, maxArgs: 1, result: 'text',
    run: ([value], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      const t = wallTimeOf(date, env);
      return `${two(t.hour)}:${two(t.minute)}:${two(t.second)}`;
    },
    usage: 'TIMESTR(date)', help: 'The time of day as text like 14:30:00.',
  },
  {
    name: 'DATETIME_FORMAT', minArgs: 1, maxArgs: 2, result: 'text',
    run: ([value, pattern], env) => { const date = toDate(value ?? null); return date === null ? null : formatDate(date, toText(pattern ?? null), env); },
    usage: 'DATETIME_FORMAT(date, pattern)', help: 'A date as text in a given pattern.',
  },
  {
    name: 'DATETIME_PARSE', minArgs: 1, maxArgs: 3, result: 'dateTime',
    run: ([value, pattern, locale], env) => {
      const text = toText(value ?? null);
      if (text === '') return null;
      const p = toText(pattern ?? null);
      const l = toText(locale ?? null);
      return parseDate(text, p === '' ? null : p, env, l === '' ? 'en' : l);
    },
    usage: 'DATETIME_PARSE(text, pattern, locale)', help: 'Text as a date and time, in a given pattern or in ISO form.',
  },
  {
    name: 'SET_TIMEZONE', minArgs: 2, maxArgs: 2, result: 'dateTime',
    run: ([value, zone], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      const name = toText(zone ?? null).trim();
      let id: string;
      try { id = Temporal.PlainDateTime.from('2000-01-01T00:00').toZonedDateTime(name).timeZoneId; }
      catch { throw new FormulaError('ERROR', 'This time zone is not known'); }
      return new FormulaDate(instantOf(date, env), true, { zone: id, locale: date.locale });
    },
    usage: 'SET_TIMEZONE(date, zone)', help: 'The same moment, shown in another time zone.',
  },
  {
    name: 'SET_LOCALE', minArgs: 2, maxArgs: 2, result: 'dateTime',
    run: ([value, locale], env) => {
      const date = toDate(value ?? null);
      if (date === null) return null;
      const canonical = knownLocale(toText(locale ?? null).trim());
      return new FormulaDate(instantOf(date, env), true, { zone: date.zone, locale: canonical });
    },
    usage: 'SET_LOCALE(date, locale)', help: 'The same moment, with another language for names.',
  },
  {
    name: 'FROMNOW', minArgs: 1, maxArgs: 1, result: 'text', clock: 'now',
    run: ([value], env) => distance(value ?? null, env),
    usage: 'FROMNOW(date)', help: 'The time from a date until now, as text.',
  },
  {
    name: 'TONOW', minArgs: 1, maxArgs: 1, result: 'text', clock: 'now',
    run: ([value], env) => distance(value ?? null, env),
    usage: 'TONOW(date)', help: 'The time from now until a date, as text.',
  },
];
