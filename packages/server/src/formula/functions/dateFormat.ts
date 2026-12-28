import type { FormulaEnv } from '../values.ts';
import { FormulaDate, FormulaError } from '../values.ts';
import { plainOf, weekNumOf, zoneOf } from './dateMath.ts';
import { startOfDay, zoned } from '../../time/zones.ts';

/** Names of months and weekdays come from Intl, in the locale of the date, cached in a bounded map. */
const formatters = new Map<string, Intl.DateTimeFormat>();
const named = (locale: string, kind: 'month' | 'weekday', long: boolean): Intl.DateTimeFormat => {
  const key = `${locale}|${kind}|${long}`;
  const found = formatters.get(key);
  if (found !== undefined) return found;
  if (formatters.size >= 200) formatters.delete(formatters.keys().next().value!);
  const made = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC', ...(kind === 'month' ? { month: long ? 'long' : 'short' } : { weekday: long ? 'long' : 'short' }),
  });
  formatters.set(key, made);
  return made;
};
const monthName = (locale: string, month: number, long: boolean): string => named(locale, 'month', long).format(new Date(Date.UTC(2000, month - 1, 1)));
const weekdayName = (locale: string, dayOfWeek: number, long: boolean): string => named(locale, 'weekday', long).format(new Date(Date.UTC(2000, 0, 2 + (dayOfWeek % 7))));
const monthNames = (locale: string, long: boolean): string[] => Array.from({ length: 12 }, (_v, i) => monthName(locale, i + 1, long));
const weekdayNames = (locale: string, long: boolean): string[] => Array.from({ length: 7 }, (_v, i) => weekdayName(locale, (i % 7) + 1, long));

export const knownLocale = (text: string): string => {
  let canonical: string | undefined;
  try { canonical = Intl.getCanonicalLocales(text)[0]; } catch { /* Not even the form of one. */ }
  if (canonical === undefined) throw new FormulaError('ERROR', 'This locale is not known');
  if (new Intl.DateTimeFormat(canonical).resolvedOptions().locale.split('-')[0] !== canonical.split('-')[0])
    throw new FormulaError('ERROR', 'This locale is not known');
  return canonical;
};

interface Ctx { plain: Temporal.PlainDate; time: Temporal.PlainTime; offset: string; ms: number; locale: string; week: number }
const ctxOf = (date: FormulaDate, env: FormulaEnv): Ctx => {
  const locale = date.locale ?? 'en';
  if (!date.hasTime) {
    return { plain: zoned(date.ms, 'UTC').toPlainDate(), time: new Temporal.PlainTime(0), offset: '+00:00', ms: date.ms, locale, week: weekNumOf(date, 0, env) };
  }
  const z = zoned(date.ms, zoneOf(date, env));
  return { plain: z.toPlainDate(), time: z.toPlainTime(), offset: z.offset, ms: date.ms, locale, week: weekNumOf(date, 0, env) };
};

const pad = (n: number, w: number): string => String(n).padStart(w, '0');
const two = (n: number): string => pad(n, 2);
const ordinal = (n: number): string => {
  const r = n % 100;
  if (r >= 11 && r <= 13) return 'th';
  return n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
};
const textOf = (pattern: string, c: Ctx): string => {
  const out: string[] = [];
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i]!;
    if (ch === '[') {
      const end = pattern.indexOf(']', i);
      if (end < 0) { out.push(pattern.slice(i + 1)); break; }
      out.push(pattern.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    const token = TOKENS.find(([key]) => pattern.startsWith(key, i));
    if (token !== undefined) { out.push(token[1](c)); i += token[0].length; continue; }
    out.push(ch);
    i++;
  }
  return out.join('');
};

const TOKENS: readonly (readonly [string, (c: Ctx) => string])[] = [
  ['YYYY', (c) => pad(c.plain.year, 4)], ['MMMM', (c) => monthName(c.locale, c.plain.month, true)],
  ['DDDD', (c) => pad(c.plain.dayOfYear, 3)], ['dddd', (c) => weekdayName(c.locale, c.plain.dayOfWeek, true)],
  ['LLLL', (c) => textOf('dddd, MMMM D, YYYY h:mm A', c)], ['SSS', (c) => pad(c.time.millisecond, 3)],
  ['DDD', (c) => String(c.plain.dayOfYear)], ['MMM', (c) => monthName(c.locale, c.plain.month, false)],
  ['ddd', (c) => weekdayName(c.locale, c.plain.dayOfWeek, false)], ['LLL', (c) => textOf('MMMM D, YYYY h:mm A', c)],
  ['LTS', (c) => textOf('h:mm:ss A', c)], ['Do', (c) => String(c.plain.day) + ordinal(c.plain.day)],
  ['ZZ', (c) => c.offset.replace(':', '')], ['YY', (c) => two(c.plain.year % 100)], ['MM', (c) => two(c.plain.month)],
  ['DD', (c) => two(c.plain.day)], ['HH', (c) => two(c.time.hour)], ['hh', (c) => two(c.time.hour % 12 || 12)],
  ['kk', (c) => two(c.time.hour || 24)], ['mm', (c) => two(c.time.minute)], ['ss', (c) => two(c.time.second)],
  ['SS', (c) => two(Math.floor(c.time.millisecond / 10))], ['WW', (c) => two(c.plain.weekOfYear ?? 0)], ['ww', (c) => two(c.week)],
  ['LT', (c) => textOf('h:mm A', c)], ['LL', (c) => textOf('MMMM D, YYYY', c)], ['Q', (c) => String(Math.floor((c.plain.month - 1) / 3) + 1)],
  ['M', (c) => String(c.plain.month)], ['D', (c) => String(c.plain.day)], ['d', (c) => String(c.plain.dayOfWeek % 7)],
  ['E', (c) => String(c.plain.dayOfWeek)], ['w', (c) => String(c.week)], ['W', (c) => String(c.plain.weekOfYear)],
  ['H', (c) => String(c.time.hour)], ['h', (c) => String(c.time.hour % 12 || 12)], ['k', (c) => String(c.time.hour || 24)],
  ['m', (c) => String(c.time.minute)], ['s', (c) => String(c.time.second)], ['S', (c) => String(Math.floor(c.time.millisecond / 100))],
  ['A', (c) => (c.time.hour < 12 ? 'AM' : 'PM')], ['a', (c) => (c.time.hour < 12 ? 'am' : 'pm')], ['Z', (c) => c.offset],
  ['X', (c) => String(Math.floor(c.ms / 1000))], ['x', (c) => String(c.ms)], ['L', (c) => textOf('MM/DD/YYYY', c)],
];

export const formatDate = (date: FormulaDate, pattern: string | null, env: FormulaEnv): string => {
  const text = pattern === null || pattern === '' ? 'YYYY-MM-DDTHH:mm:ssZ' : pattern;
  if (text.length > 200) throw new FormulaError('ERROR', 'This pattern is too long');
  const out = textOf(text, ctxOf(date, env));
  if (out.length > 100_000) throw new FormulaError('ERROR', 'This text is too long');
  return out;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?$/;
const tryPlain = (year: number, month: number, day: number): Temporal.PlainDate => {
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new FormulaError('ERROR', 'This date does not exist');
  const iso = `${year}-${two(month)}-${two(day)}`;
  try { return Temporal.PlainDate.from(iso); } catch { throw new FormulaError('ERROR', 'This date does not exist'); }
};
const parseIso = (text: string, env: FormulaEnv): FormulaDate => {
  const day = ISO_DATE.exec(text);
  if (day !== null) {
    const plain = tryPlain(Number(day[1]), Number(day[2]), Number(day[3]));
    return new FormulaDate(startOfDay(plain.toString(), env.timeZone), true);
  }
  const m = ISO_TIME.exec(text);
  if (m === null) throw new FormulaError('ERROR', 'This text is not a date');
  const plain = tryPlain(Number(m[1]), Number(m[2]), Number(m[3]));
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  if (hour > 23 || minute > 59 || second > 59) throw new FormulaError('ERROR', 'This text is not a date');
  const millis = m[7] === undefined ? 0 : Number((m[7] + '000').slice(0, 3));
  try {
    const at = Temporal.PlainDateTime.from({ year: plain.year, month: plain.month, day: plain.day, hour, minute, second, millisecond: millis });
    return new FormulaDate(at.toZonedDateTime(m[8] === 'Z' ? 'UTC' : m[8] ?? env.timeZone).epochMilliseconds, true);
  } catch { throw new FormulaError('ERROR', 'This text is not a date'); }
};

type PToken =
  | { kind: 'year'; width: 2 | 4 } | { kind: 'month'; width: 1 | 2 } | { kind: 'monthName'; long: boolean }
  | { kind: 'day'; width: 1 | 2 } | { kind: 'hour'; width: 1 | 2 } | { kind: 'hour12'; width: 1 | 2 } | { kind: 'hour24'; width: 1 | 2 }
  | { kind: 'minute'; width: 1 | 2 } | { kind: 'second'; width: 1 | 2 } | { kind: 'fraction'; digits: 1 | 2 | 3 }
  | { kind: 'ampm' } | { kind: 'offset'; colon: boolean } | { kind: 'weekdayName'; long: boolean } | { kind: 'literal'; text: string };
const PTOKENS: readonly (readonly [string, PToken])[] = [
  ['YYYY', { kind: 'year', width: 4 }], ['MMMM', { kind: 'monthName', long: true }], ['dddd', { kind: 'weekdayName', long: true }],
  ['SSS', { kind: 'fraction', digits: 3 }], ['MMM', { kind: 'monthName', long: false }], ['ddd', { kind: 'weekdayName', long: false }],
  ['YY', { kind: 'year', width: 2 }], ['MM', { kind: 'month', width: 2 }], ['DD', { kind: 'day', width: 2 }],
  ['HH', { kind: 'hour', width: 2 }], ['hh', { kind: 'hour12', width: 2 }], ['kk', { kind: 'hour24', width: 2 }],
  ['mm', { kind: 'minute', width: 2 }], ['ss', { kind: 'second', width: 2 }], ['ZZ', { kind: 'offset', colon: false }],
  ['SS', { kind: 'fraction', digits: 2 }], ['M', { kind: 'month', width: 1 }], ['D', { kind: 'day', width: 1 }],
  ['H', { kind: 'hour', width: 1 }], ['h', { kind: 'hour12', width: 1 }], ['k', { kind: 'hour24', width: 1 }],
  ['m', { kind: 'minute', width: 1 }], ['s', { kind: 'second', width: 1 }], ['S', { kind: 'fraction', digits: 1 }],
  ['A', { kind: 'ampm' }], ['a', { kind: 'ampm' }], ['Z', { kind: 'offset', colon: true }],
];
const tokenize = (pattern: string): PToken[] => {
  const out: PToken[] = [];
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i]!;
    if (ch === '[') {
      const end = pattern.indexOf(']', i);
      if (end < 0) { out.push({ kind: 'literal', text: pattern.slice(i + 1) }); break; }
      out.push({ kind: 'literal', text: pattern.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const token = PTOKENS.find(([key]) => pattern.startsWith(key, i));
    if (token !== undefined) { out.push(token[1]); i += token[0].length; continue; }
    out.push({ kind: 'literal', text: ch });
    i++;
  }
  return out;
};
const bad = (): never => { throw new FormulaError('ERROR', 'This text does not fit the pattern'); };
const digits = (text: string, at: number, n: number): number | null => {
  if (at + n > text.length) return null;
  for (let k = at; k < at + n; k++) if (text[k]! < '0' || text[k]! > '9') return null;
  return Number(text.slice(at, at + n));
};
const readFlex = (text: string, at: number, width: 1 | 2): { n: number; len: number } | null => {
  const one = digits(text, at, 1);
  if (one === null) return null;
  const two = digits(text, at, 2);
  if (width === 1 && two !== null) return { n: two, len: 2 };
  return width === 1 ? { n: one, len: 1 } : two === null ? null : { n: two, len: 2 };
};
const longestName = (text: string, at: number, names: readonly string[]): { index: number; len: number } | null => {
  let best: { index: number; len: number } | null = null;
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    if (best === null || name.length > best.len) {
      if (text.slice(at, at + name.length).toLowerCase() === name.toLowerCase()) best = { index: i, len: name.length };
    }
  }
  return best;
};

/** Text read side by side with the pattern; no regular expression is built from it. */
export const parseDate = (text: string, pattern: string | null, env: FormulaEnv, locale = 'en'): FormulaDate => {
  if (pattern === null || pattern === '') return parseIso(text, env);
  if (pattern.length > 200) throw new FormulaError('ERROR', 'This pattern is too long');
  const l = knownLocale(locale);
  const shortMonths = monthNames(l, false);
  const longMonths = monthNames(l, true);
  const shortWeek = weekdayNames(l, false);
  const longWeek = weekdayNames(l, true);
  let i = 0;
  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let millis = 0;
  let hour12: number | null = null;
  let hour24: number | null = null;
  let ampm: 'AM' | 'PM' | null = null;
  let offset: string | null = null;
  for (const t of tokenize(pattern)) {
    switch (t.kind) {
      case 'year': {
        const n = digits(text, i, t.width);
        if (n === null) return bad();
        year = t.width === 2 ? (n >= 69 ? 1900 + n : 2000 + n) : n;
        i += t.width;
        break;
      }
      case 'month': case 'day': case 'hour': case 'minute': case 'second': {
        const hit = readFlex(text, i, t.width);
        if (hit === null) return bad();
        if (t.kind === 'month') month = hit.n;
        else if (t.kind === 'day') day = hit.n;
        else if (t.kind === 'hour') hour = hit.n;
        else if (t.kind === 'minute') minute = hit.n;
        else second = hit.n;
        i += hit.len;
        break;
      }
      case 'hour12': {
        const hit = readFlex(text, i, t.width);
        if (hit === null || hit.n < 1 || hit.n > 12) return bad();
        hour12 = hit.n;
        i += hit.len;
        break;
      }
      case 'hour24': {
        const hit = readFlex(text, i, t.width);
        if (hit === null || hit.n < 1 || hit.n > 24) return bad();
        hour24 = hit.n;
        i += hit.len;
        break;
      }
      case 'fraction': {
        const n = digits(text, i, t.digits);
        if (n === null) return bad();
        millis = n * 10 ** (3 - t.digits);
        i += t.digits;
        break;
      }
      case 'ampm': {
        const up = text.slice(i, i + 2).toUpperCase();
        if (up !== 'AM' && up !== 'PM') return bad();
        ampm = up;
        i += 2;
        break;
      }
      case 'offset': {
        const n = t.colon ? 6 : 5;
        const s = text.slice(i, i + n);
        if (!(t.colon ? /^[+-]\d{2}:\d{2}$/.test(s) : /^[+-]\d{2}\d{2}$/.test(s))) return bad();
        offset = t.colon ? s : `${s.slice(0, 3)}:${s.slice(3)}`;
        i += n;
        break;
      }
      case 'monthName': {
        const hit = longestName(text, i, t.long ? longMonths : shortMonths);
        if (hit === null) return bad();
        month = hit.index + 1;
        i += hit.len;
        break;
      }
      case 'weekdayName': {
        const hit = longestName(text, i, t.long ? longWeek : shortWeek);
        if (hit === null) return bad();
        i += hit.len;
        break;
      }
      case 'literal':
        if (!text.startsWith(t.text, i)) return bad();
        i += t.text.length;
        break;
    }
  }
  if (i !== text.length || year === null) return bad();
  if (hour12 !== null) {
    if (ampm === null) throw new FormulaError('ERROR', 'AM or PM is needed');
    hour = (hour12 % 12) + (ampm === 'PM' ? 12 : 0);
  } else if (hour24 !== null) hour = hour24 % 24;
  if (hour > 23 || minute > 59 || second > 59) return bad();
  // "12/2026" means the first of the month.
  const plain = tryPlain(year, month ?? 1, day ?? 1);
  try {
    const at = Temporal.PlainDateTime.from({ year: plain.year, month: plain.month, day: plain.day, hour, minute, second, millisecond: millis });
    return new FormulaDate(at.toZonedDateTime(offset ?? env.timeZone).epochMilliseconds, true, ...(l === 'en' ? [] : [{ locale: l } as const]));
  } catch { return bad(); }
};
