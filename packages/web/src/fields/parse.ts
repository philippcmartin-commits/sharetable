import { locale, t } from '@sharetable/shared';
import { decimalSign, inWords } from './numerals.ts';
import type { Look } from './look.ts';

/** What may stand before or after a number: a sign for money, up to three letters like CHF, or a percent sign. */
const UNIT = '(?:\\p{Sc}|\\p{L}{1,3}|%)?';
/** Text that a person typed, as a value. null: it can't be understood. Signs around a number, like € or %, don't matter. */
export function parseNumber(text: string): number | null {
  const plain = text.replace(/[\s\u00a0\u202f'’]/g, '').replace(new RegExp(`^([-+]?)${UNIT}([-+]?)`, 'u'), '$1$2').replace(new RegExp(`${UNIT}$`, 'u'), '');
  const match = /^([-+]?)([\d.,]+)$/.exec(plain);
  const digits = match?.[2] ?? '';
  if (!match || !/\d/.test(digits)) return null;
  const [points, commas] = [digits.split('.').length - 1, digits.split(',').length - 1];
  const isGrouped = (sign: string): boolean => new RegExp(`^\\d{1,3}(\\${sign}\\d{3})+$`).test(digits.split(sign === ',' ? '.' : ',')[0] ?? '');
  let number: string;
  if (points > 0 && commas > 0) {
    // The last sign is the decimal one, the other one groups thousands.
    const [group, decimal] = digits.lastIndexOf('.') > digits.lastIndexOf(',') ? [',', '.'] as const : ['.', ','] as const;
    if (digits.split(decimal).length > 2 || !isGrouped(group)) return null;
    number = digits.replaceAll(group, '').replace(decimal, '.');
  } else if (commas > 1 || points > 1) {
    const sign = commas > 1 ? ',' : '.';
    if (!isGrouped(sign)) return null;
    number = digits.replaceAll(sign, '');
    // "1,234" is read as it is shown: a thousand in English, and in German one and a bit. "1,5" and "0,234" are decimals everywhere.
  } else {
    const group = decimalSign() === ',' ? '.' : ',';
    number = new RegExp(`^[1-9]\\d{0,2}\\${group}\\d{3}$`).test(digits) ? digits.replace(group, '') : digits.replace(',', '.');
  }
  const value = Number(`${match[1] === '-' ? '-' : ''}${number}`);
  return Number.isFinite(value) ? value : null;
}
export function parsePercent(text: string): number | null {
  return percentOf(parseNumber(text));
}
export function percentOf(value: number | null): number | null {
  // Moves the point in the text of the number: 25.6 / 100 would be 0.25600000000000003 for some values.
  return value === null ? null : Number(`${value}e-2`) || Number((value / 100).toPrecision(15));
}
/** Seconds. A number alone counts the smallest unit shown: minutes for h:mm, otherwise seconds. */
export function parseDuration(text: string, format: 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S'): number | null {
  const plain = text.trim().toLowerCase().replace(',', '.');
  const sign = plain.startsWith('-') ? -1 : 1;
  const body = plain.replace(/^[-+]\s*/, '');
  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/.exec(body);
  if (clock) return Number(clock[2]) > 59 || Number(clock[3] ?? 0) >= 60 ? null : sign * (Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] ?? 0));
  const words = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?)?$/.exec(body);
  if (words && body !== '') return sign * (Number(words[1] ?? 0) * 3600 + Number(words[2] ?? 0) * 60 + Number(words[3] ?? 0));
  return /^\d+(\.\d+)?$/.test(body) ? sign * Number(body) * (format === 'h:mm' ? 60 : 1) : null;
}

/** As words are compared: "Aujourd’hui" and "aujourd'hui" are the same, and so are "août" and "aout". */
const bareWords = (text: string): string => text.trim().toLowerCase().replaceAll('’', '\'').normalize('NFD').replace(/\p{M}/gu, '');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** YYYY-MM-DD. ISO always works, and so do English words, whatever the language of the app is. With slashes, `us` reads the month first and everything else the day, except for `local`, which follows the language of the app. */
export function parseDay(text: string, format: Extract<Look, { as: 'date' }>['format'], today = Temporal.Now.plainDateISO()): string | null {
  const plain = bareWords(text);
  const near = { [bareWords(t('today'))]: 0, [bareWords(t('tomorrow'))]: 1, [bareWords(t('yesterday'))]: -1, today: 0, tomorrow: 1, yesterday: -1 }[plain];
  if (near !== undefined) return today.add({ days: near }).toString();
  const make = (year: string | undefined, month: number, day: string | undefined): string | null => {
    const full = year === undefined ? today.year : year.length === 2 ? 2000 + Number(year) : Number(year);
    try { return Temporal.PlainDate.from({ year: full, month, day: Number(day) }, { overflow: 'reject' }).toString(); } catch { return null; }
  };
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(plain);
  if (iso) return make(iso[1], Number(iso[2]), iso[3]);
  const parts = /^(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{4}|\d{2}))?\.?$/.exec(plain);
  // A point between the numbers is only used where the day comes first.
  if (parts) return format === 'us' || (monthFirst(format) && !plain.includes('.')) ? make(parts[3], Number(parts[1]), parts[2]) : make(parts[3], Number(parts[2]), parts[1]);
  const words = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/.exec(plain) ?? /^(\d{1,2})(?:\.|er)? ([a-z]{3,9})\.?(?: (\d{4}))?$/.exec(plain);
  if (!words) return null;
  const [month = '', day] = /^\d/.test(words[1] ?? '') ? [words[2], words[1]] : [words[1], words[2]];
  const at = monthOf(month);
  return at < 0 ? null : make(words[3], at + 1, day);
}
/** Slow to make, and pasting reads thousands of dates. */
const monthNames = new Map<string, readonly string[]>();
/** The names of the months in the language of the app, or the beginning of one that only fits one month. English ones always work. */
function monthOf(written: string): number {
  const where = locale();
  const names = monthNames.get(where) ?? MONTHS.map((_, index) => bareWords(new Date(Date.UTC(2026, index)).toLocaleDateString(where, { month: 'long', timeZone: 'UTC' })));
  monthNames.set(where, names);
  const fitting = names.flatMap((name, index) => (name.startsWith(written) ? [index] : []));
  return fitting.length === 1 ? fitting[0] ?? -1 : MONTHS.indexOf(written.slice(0, 3));
}
const monthFirst = (format: string): boolean => (format === 'local' || format === 'friendly') && new Intl.DateTimeFormat(format === 'friendly' ? inWords()
  : locale()).formatToParts(0).find(({ type }) => type === 'day' || type === 'month')?.type === 'month';
/** HH:MM */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\.?$/.exec(text.trim().toLowerCase());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (match[3]) { if (hour < 1 || hour > 12) return null; hour = (hour % 12) + (match[3] === 'p' ? 12 : 0); }
  return hour > 23 || minute > 59 ? null : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
