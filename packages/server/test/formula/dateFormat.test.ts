import { ENGLISH, speakAs } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { dateFunctions } from '../../src/formula/functions/dates.ts';
import type { FormulaFunction } from '../../src/formula/functionTypes.ts';
import { FormulaDate, type FormulaEnv, type FormulaValue } from '../../src/formula/values.ts';

const env = (zone = 'UTC', now = 0): FormulaEnv => ({ timeZone: zone, nowMs: now });
const fn = (name: string): FormulaFunction => {
  const found = dateFunctions.find((f) => f.name === name);
  if (found === undefined) throw new Error(`${name} is missing`);
  return found;
};
const call = (name: string, args: FormulaValue[], e: FormulaEnv = env()): FormulaValue => fn(name).run?.(args, e) ?? null;
const day = (y: number, m: number, d: number): FormulaDate => new FormulaDate(Date.UTC(y, m - 1, d), false);
const at = (text: string): FormulaDate => new FormulaDate(Temporal.PlainDateTime.from(text).toZonedDateTime('UTC').epochMilliseconds, true);
const zoned = (text: string, zone: string): FormulaDate =>
  new FormulaDate(Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds, true);
const expected = (text: string, zone: string): FormulaDate =>
  new FormulaDate(Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds, true);

describe('DATETIME_FORMAT', () => {
  it.each<[FormulaDate, string | null, string, string]>([
    [at('2026-12-25T14:30:00'), null, 'UTC', '2026-12-25T14:30:00+00:00'],
    [zoned('2026-12-25T14:30', 'Europe/Berlin'), null, 'Europe/Berlin', '2026-12-25T14:30:00+01:00'],
    [day(2026, 12, 25), null, 'Europe/Berlin', '2026-12-25T00:00:00+00:00'],
    [at('2026-12-25T14:30:00'), 'YYYY-MM-DD', 'UTC', '2026-12-25'],
    [at('2026-12-25T14:30:00'), 'YY/M/D', 'UTC', '26/12/25'],
    [at('2026-12-25T14:30:00'), 'Q', 'UTC', '4'],
    [at('2026-12-25T14:30:00'), 'DDD DDDD', 'UTC', '359 359'],
    [at('2026-12-25T14:30:00'), 'Do', 'UTC', '25th'],
    [at('2026-12-25T14:30:00'), 'dddd, MMMM D', 'UTC', 'Friday, December 25'],
    [at('2026-12-25T14:30:00'), 'ddd d E', 'UTC', 'Fri 5 5'],
    [day(2021, 1, 1), 'w W', 'UTC', '1 53'],
    [at('2026-12-25T00:00:00'), 'H HH h hh k kk', 'UTC', '0 00 12 12 24 24'],
    [at('2026-12-25T14:00:00'), 'H HH h hh k kk', 'UTC', '14 14 2 02 14 14'],
    [at('2026-12-25T14:30:07.123'), 'm mm s ss S SS SSS', 'UTC', '30 30 7 07 1 12 123'],
    [at('2026-12-25T09:05:00'), 'A a', 'UTC', 'AM am'],
    [at('2026-12-25T14:30:00'), 'A a', 'UTC', 'PM pm'],
    [zoned('2026-12-25T14:30', 'Europe/Berlin'), 'Z ZZ', 'Europe/Berlin', '+01:00 +0100'],
    [at('2026-12-25T14:30:00'), 'X x', 'UTC', '1798209000 1798209000000'],
    [at('2026-12-25T14:30:07'), 'L LL LLL LLLL LT LTS', 'UTC', '12/25/2026 December 25, 2026 December 25, 2026 2:30 PM Friday, December 25, 2026 2:30 PM 2:30 PM 2:30:07 PM'],
    [at('2026-12-25T14:30:00'), '[Year:] YYYY', 'UTC', 'Year: 2026'],
    [zoned('2026-03-29T12:00', 'Europe/Berlin'), 'Z', 'Europe/Berlin', '+02:00'],
    [at('0500-06-15T00:00:00'), 'YYYY', 'UTC', '0500'],
    [day(2026, 1, 1), 'Do', 'UTC', '1st'],
  ])('%s with %s', (date, pattern, zone, text) => expect(call('DATETIME_FORMAT', pattern === null ? [date] : [date, pattern], env(zone))).toBe(text));
  it('uses the locale of the date', () => {
    const result = call('SET_LOCALE', [at('2026-12-25T00:00:00'), 'de']) as FormulaDate;
    expect(call('DATETIME_FORMAT', [result, 'MMMM dddd'])).toBe('Dezember Freitag');
  });
  it('refuses a long pattern and keeps blanks', () => {
    expect(() => call('DATETIME_FORMAT', [at('2026-12-25T00:00:00'), 'Y'.repeat(201)])).toThrow(/pattern/);
    expect(call('DATETIME_FORMAT', [null, 'YYYY'])).toBe(null);
    expect(fn('DATETIME_FORMAT').result).toBe('text');
  });
});

describe('DATETIME_PARSE', () => {
  it.each<[string, string | null, string, string, FormulaDate]>([
    ['2026-12-25', null, 'en', 'UTC', expected('2026-12-25T00:00', 'UTC')],
    ['2026-12-25', null, 'en', 'Europe/Berlin', expected('2026-12-25T00:00', 'Europe/Berlin')],
    ['2026-12-25T14:30', null, 'en', 'UTC', expected('2026-12-25T14:30', 'UTC')],
    ['2026-12-25T14:30:00+05:30', null, 'en', 'UTC', expected('2026-12-25T14:30', '+05:30')],
    ['2026-12-25T14:30:00.123Z', null, 'en', 'UTC', expected('2026-12-25T14:30:00.123', 'UTC')],
    ['12/25/2026', 'MM/DD/YYYY', 'en', 'UTC', expected('2026-12-25T00:00', 'UTC')],
    ['2026-12-25 14:30', 'YYYY-MM-DD HH:mm', 'en', 'UTC', expected('2026-12-25T14:30', 'UTC')],
    ['2026-12-25 2:30 PM', 'YYYY-MM-DD h:mm A', 'en', 'UTC', expected('2026-12-25T14:30', 'UTC')],
    ['2026-12-25 12:00 AM', 'YYYY-MM-DD h:mm A', 'en', 'UTC', expected('2026-12-25T00:00', 'UTC')],
    ['2026-12-25 24:30', 'YYYY-MM-DD k:mm', 'en', 'UTC', expected('2026-12-25T00:30', 'UTC')],
    ['2026-12-25 14:30 +05:30', 'YYYY-MM-DD HH:mm Z', 'en', 'UTC', expected('2026-12-25T14:30', '+05:30')],
    ['2026-12-25 14:30 +0530', 'YYYY-MM-DD HH:mm ZZ', 'en', 'UTC', expected('2026-12-25T14:30', '+05:30')],
    ['12/25/69', 'MM/DD/YY', 'en', 'UTC', expected('1969-12-25T00:00', 'UTC')],
    ['02/05/25', 'MM/DD/YY', 'en', 'UTC', expected('2025-02-05T00:00', 'UTC')],
    ['February 28, 2024', 'MMMM D, YYYY', 'en', 'UTC', expected('2024-02-28T00:00', 'UTC')],
    ['Fri, Feb 5, 2026', 'ddd, MMM D, YYYY', 'en', 'UTC', expected('2026-02-05T00:00', 'UTC')],
    ['25. Dezember 2026', 'D. MMMM YYYY', 'de', 'UTC', new FormulaDate(expected('2026-12-25T00:00', 'UTC').ms, true, { locale: 'de' })],
    ['2026-12-25T14:30:00.5Z', null, 'en', 'UTC', expected('2026-12-25T14:30:00.500', 'UTC')],
  ])('%s with %s', (text, pattern, locale, zone, date) => {
    expect(call('DATETIME_PARSE', pattern === null ? [text] : [text, pattern, locale], env(zone))).toEqual(date);
  });
  it('refuses text that does not fit', () => {
    expect(() => call('DATETIME_PARSE', ['2026-02-30'])).toThrow(/does not exist/);
    expect(() => call('DATETIME_PARSE', ['2026-13-01'])).toThrow(/does not exist/);
    expect(() => call('DATETIME_PARSE', ['25.12.2026'])).toThrow(/not a date/);
    expect(() => call('DATETIME_PARSE', ['2026-12-25T14:30', 'YYYY'])).toThrow(/does not fit/);
    expect(() => call('DATETIME_PARSE', ['12/25', 'MM/DD/YYYY'])).toThrow(/does not fit/);
    expect(() => call('DATETIME_PARSE', ['February 30, 2024', 'MMMM D, YYYY'])).toThrow(/does not exist/);
    expect(() => call('DATETIME_PARSE', ['2026-12-25 2:30', 'YYYY-MM-DD h:mm'])).toThrow(/AM or PM/);
    expect(() => call('DATETIME_PARSE', ['2026-12-25 14:30', 'YYYY-MM-DD HH:mm', 'xx'])).toThrow(/locale/);
  });
  it('keeps blanks and declares a dateTime', () => {
    expect(call('DATETIME_PARSE', [''])).toBe(null);
    expect(fn('DATETIME_PARSE').result).toBe('dateTime');
  });
});

it('writes milliseconds before 1970 and reads a month alone', () => {
  const zone = { timeZone: 'UTC', nowMs: 0 };
  expect(call('DATETIME_FORMAT', [new FormulaDate(-1, true), 'HH:mm:ss.SSS'], zone)).toBe('23:59:59.999');
  expect(call('DATETIME_PARSE', ['12/2026', 'MM/YYYY'], zone)).toEqual(new FormulaDate(Date.parse('2026-12-01'), true));
});
it('gives everybody the same months, whatever their language is', () => {
  speakAs(() => ({ language: 'de', locale: 'de', words: {} }));
  try { expect(call('DATETIME_FORMAT', [day(2026, 12, 25), 'D MMMM YYYY'])).toBe('25 December 2026'); } finally { speakAs(() => ENGLISH); }
});
