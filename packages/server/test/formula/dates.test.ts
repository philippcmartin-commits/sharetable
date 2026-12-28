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

describe('TODAY and NOW', () => {
  it.each<[number, string, FormulaDate]>([
    [Date.UTC(2026, 11, 25, 5), 'America/New_York', day(2026, 12, 25)],
    [Date.UTC(2026, 11, 25, 20), 'Asia/Kolkata', day(2026, 12, 26)],
    [Date.UTC(2026, 11, 25), 'UTC', day(2026, 12, 25)],
    [Date.UTC(2027, 0, 1, 0, 30), 'America/New_York', day(2026, 12, 31)],
    [Date.UTC(2026, 11, 25, 23, 30), 'Europe/Berlin', day(2026, 12, 26)],
  ])('TODAY at %i in %s', (now, zone, expected) => expect(call('TODAY', [], env(zone, now))).toEqual(expected));
  it('TODAY runs once a day and NOW follows the clock', () => {
    expect(fn('TODAY').clock).toBe('day');
    expect(fn('NOW').clock).toBe('now');
    expect(call('NOW', [], env('UTC', 123456))).toEqual(new FormulaDate(123456, true));
  });
  it('declares its result types', () => {
    expect(fn('TODAY').result).toBe('date');
    expect(fn('NOW').result).toBe('dateTime');
  });
});

describe('date parts', () => {
  it.each<[string, FormulaValue[], string, FormulaValue]>([
    ['YEAR', [day(2026, 12, 25)], 'UTC', 2026],
    ['YEAR', [at('2026-12-31T23:30:00')], 'Asia/Kolkata', 2027],
    ['YEAR', [at('2026-12-31T23:30:00')], 'Europe/Berlin', 2027],
    ['YEAR', [day(2027, 1, 1)], 'UTC', 2027],
    ['YEAR', ['2026-05-06'], 'UTC', 2026],
    ['YEAR', [null], 'UTC', null],
    ['MONTH', [day(2026, 12, 25)], 'UTC', 12],
    ['MONTH', [at('2026-11-30T19:00:00')], 'Asia/Kolkata', 12],
    ['MONTH', [at('2026-12-31T23:30:00')], 'Europe/Berlin', 1],
    ['MONTH', [day(2026, 1, 1)], 'UTC', 1],
    ['MONTH', [null], 'UTC', null],
    ['DAY', [day(2026, 12, 25)], 'UTC', 25],
    ['DAY', [at('2026-12-25T19:00:00')], 'Asia/Kolkata', 26],
    ['DAY', [at('2026-12-25T23:30:00')], 'Europe/Berlin', 26],
    ['DAY', [day(2026, 1, 31)], 'UTC', 31],
    ['DAY', [null], 'UTC', null],
    ['HOUR', [day(2026, 12, 25)], 'UTC', 0],
    ['HOUR', [at('2026-12-25T14:30:00')], 'UTC', 14],
    ['HOUR', [at('2026-12-25T14:30:00')], 'Asia/Kolkata', 20],
    ['HOUR', [at('2026-03-29T12:00:00')], 'Europe/Berlin', 14],
    ['HOUR', [at('2026-12-25T23:59:59')], 'UTC', 23],
    ['HOUR', [null], 'UTC', null],
    ['MINUTE', [day(2026, 12, 25)], 'UTC', 0],
    ['MINUTE', [at('2026-12-25T14:37:12')], 'UTC', 37],
    ['MINUTE', [at('2026-12-25T14:37:12')], 'Asia/Kolkata', 7],
    ['MINUTE', [at('2026-12-25T14:00:59')], 'UTC', 0],
    ['MINUTE', [null], 'UTC', null],
    ['SECOND', [day(2026, 12, 25)], 'UTC', 0],
    ['SECOND', [at('2026-12-25T14:37:12')], 'UTC', 12],
    ['SECOND', [at('2026-12-25T14:37:12')], 'Asia/Kolkata', 12],
    ['SECOND', [at('2026-12-25T14:37:59')], 'UTC', 59],
    ['SECOND', [null], 'UTC', null],
  ])('%s', (name, args, zone, expected) => expect(call(name, args, env(zone))).toEqual(expected));
});

describe('WEEKDAY and WEEKNUM', () => {
  it.each<[FormulaValue[], string, FormulaValue]>([
    [[day(2026, 12, 25)], 'UTC', 5], // Friday, Sunday start
    [[day(2026, 12, 25), 'Monday'], 'UTC', 4],
    [[day(2026, 12, 27)], 'UTC', 0], // Sunday
    [[day(2026, 12, 27), 'Monday'], 'UTC', 6],
    [[day(2026, 12, 28)], 'UTC', 1], // Monday
    [[day(2026, 12, 28), 'Monday'], 'UTC', 0],
    [['2026-12-25', 'sunday'], 'UTC', 5],
    [[day(2026, 12, 25), 'MONDAY'], 'UTC', 4],
    [[null], 'UTC', null],
  ])('WEEKDAY', (args, zone, expected) => expect(call('WEEKDAY', args, env(zone))).toEqual(expected));
  it('WEEKDAY refuses another start day', () => expect(() => call('WEEKDAY', [day(2026, 12, 25), 'Tuesday'])).toThrow(/Sunday or Monday/));
  it.each<[FormulaValue[], string, FormulaValue]>([
    [[day(2026, 1, 1)], 'UTC', 1],
    [[day(2026, 1, 4)], 'UTC', 2],
    [[day(2026, 1, 1), 'Monday'], 'UTC', 1],
    [[day(2026, 1, 5), 'Monday'], 'UTC', 2],
    [[day(2026, 12, 31)], 'UTC', 53],
    [[day(2027, 1, 1)], 'UTC', 1],
    [[at('2026-12-31T23:00:00')], 'Asia/Kolkata', 1],
    [[day(2026, 12, 25)], 'Europe/Berlin', 52],
    [[null], 'UTC', null],
  ])('WEEKNUM', (args, zone, expected) => expect(call('WEEKNUM', args, env(zone))).toEqual(expected));
});

describe('DATESTR and TIMESTR', () => {
  it.each<[FormulaValue[], string, FormulaValue]>([
    [[day(2026, 12, 25)], 'UTC', '2026-12-25'],
    [[at('2026-12-25T14:30:00')], 'UTC', '2026-12-25'],
    [[at('2026-12-25T19:00:00')], 'Asia/Kolkata', '2026-12-26'],
    [[at('2026-12-25T23:30:00')], 'Europe/Berlin', '2026-12-26'],
    [['2026-12-25'], 'UTC', '2026-12-25'],
    [[null], 'UTC', null],
  ])('DATESTR', (args, zone, expected) => expect(call('DATESTR', args, env(zone))).toEqual(expected));
  it.each<[FormulaValue[], string, FormulaValue]>([
    [[day(2026, 12, 25)], 'UTC', '00:00:00'],
    [[at('2026-12-25T14:30:00')], 'UTC', '14:30:00'],
    [[at('2026-12-25T14:30:07')], 'UTC', '14:30:07'],
    [[at('2026-12-25T14:30:00')], 'Asia/Kolkata', '20:00:00'],
    [[at('2026-03-29T12:00:00')], 'Europe/Berlin', '14:00:00'],
    [[null], 'UTC', null],
  ])('TIMESTR', (args, zone, expected) => expect(call('TIMESTR', args, env(zone))).toEqual(expected));
});

describe('IS_AFTER, IS_BEFORE and IS_SAME', () => {
  it.each<[FormulaValue[], string, boolean]>([
    [[at('2026-12-25T12:00:00'), at('2026-12-25T11:00:00')], 'UTC', true],
    [[at('2026-12-25T12:00:00'), at('2026-12-25T12:00:00')], 'UTC', false],
    [[at('2026-12-25T11:00:00'), at('2026-12-25T12:00:00')], 'UTC', false],
    [[day(2026, 12, 25), at('2026-12-25T00:00:00')], 'UTC', false],
    [[day(2026, 12, 25), at('2026-12-25T00:00:00')], 'America/New_York', true],
    [[null, at('2026-12-25T12:00:00')], 'UTC', false],
  ])('IS_AFTER', (args, zone, expected) => expect(call('IS_AFTER', args, env(zone))).toBe(expected));
  it.each<[FormulaValue[], string, boolean]>([
    [[at('2026-12-25T11:00:00'), at('2026-12-25T12:00:00')], 'UTC', true],
    [[at('2026-12-25T12:00:00'), at('2026-12-25T11:00:00')], 'UTC', false],
    [[at('2026-12-25T12:00:00'), at('2026-12-25T12:00:00')], 'UTC', false],
    [[day(2026, 12, 25), at('2026-12-25T00:00:00')], 'UTC', false],
    [[null, at('2026-12-25T12:00:00')], 'UTC', false],
  ])('IS_BEFORE', (args, zone, expected) => expect(call('IS_BEFORE', args, env(zone))).toBe(expected));
  it.each<[FormulaValue[], string, boolean]>([
    [[at('2026-12-25T12:00:00'), at('2026-12-25T12:00:00')], 'UTC', true],
    [[at('2026-12-25T12:00:00'), at('2026-12-25T12:00:01')], 'UTC', false],
    [[day(2026, 12, 25), at('2026-12-25T00:00:00')], 'UTC', true],
    [[day(2026, 12, 25), at('2026-12-25T00:00:00')], 'America/New_York', false],
    [[at('2026-03-29T00:00:00'), at('2026-03-29T21:59:00'), 'day'], 'Europe/Berlin', true],
    [[at('2026-03-29T00:00:00'), at('2026-03-29T22:00:00'), 'day'], 'Europe/Berlin', false],
    [[day(2026, 1, 31), day(2026, 2, 1), 'month'], 'UTC', false],
    [[at('2026-12-31T18:30:00'), at('2026-12-31T19:00:00'), 'year'], 'Asia/Kolkata', true],
    [[day(2027, 1, 1), day(2027, 1, 2), 'week'], 'UTC', true],
    [[day(2027, 1, 2), day(2027, 1, 3), 'week'], 'UTC', false], // Saturday and Sunday
    [[day(2027, 1, 3), day(2027, 1, 9), 'w'], 'UTC', true],
    [[day(2026, 12, 1), day(2026, 12, 31), 'M'], 'UTC', true],
    [[day(2026, 4, 1), day(2026, 6, 30), 'quarter'], 'UTC', true],
    [[at('2026-10-25T00:30:00'), at('2026-10-25T01:30:00'), 'hour'], 'Europe/Berlin', false],
    [[at('2026-10-25T00:30:00'), at('2026-10-25T01:30:00')], 'Europe/Berlin', false],
    [[null, at('2026-12-25T12:00:00')], 'UTC', false],
  ])('IS_SAME', (args, zone, expected) => expect(call('IS_SAME', args, env(zone))).toBe(expected));
  it('IS_SAME refuses an unknown unit', () => expect(() => call('IS_SAME', [day(2026, 12, 25), day(2026, 12, 25), 'lightyear'])).toThrow(/unit/));
});

describe('SET_TIMEZONE and SET_LOCALE', () => {
  it.each<[FormulaDate, string, string, string]>([
    [at('2026-12-25T14:30:00'), 'Asia/Kolkata', '20:00:00', '2026-12-25'],
    [at('2026-12-25T19:00:00'), 'Asia/Kolkata', '00:30:00', '2026-12-26'],
    [at('2026-12-25T23:30:00'), 'Europe/Berlin', '00:30:00', '2026-12-26'],
    [day(2026, 12, 25), 'Asia/Kolkata', '05:30:00', '2026-12-25'],
    [at('2026-03-29T12:00:00'), 'America/New_York', '08:00:00', '2026-03-29'],
  ])('SET_TIMEZONE %s to %s', (date, zone, time, dateStr) => {
    const result = call('SET_TIMEZONE', [date, zone]) as FormulaDate;
    expect(result.hasTime).toBe(true);
    expect(call('TIMESTR', [result])).toBe(time);
    expect(call('DATESTR', [result])).toBe(dateStr);
  });
  it('SET_TIMEZONE refuses an unknown zone and keeps blanks', () => {
    expect(() => call('SET_TIMEZONE', [at('2026-12-25T12:00:00'), 'Nowhere/Nowhere'])).toThrow(/not known/);
    expect(call('SET_TIMEZONE', [null, 'UTC'])).toBe(null);
    expect(fn('SET_TIMEZONE').result).toBe('dateTime');
  });
  it.each<[string, string]>([
    ['de', 'Dezember'],
    ['es', 'diciembre'],
    ['fr', 'décembre'],
    ['en', 'December'],
    ['en-US', 'December'],
  ])('SET_LOCALE %s', (locale, month) => {
    const result = call('SET_LOCALE', [at('2026-12-25T00:00:00'), locale]) as FormulaDate;
    expect(call('DATETIME_FORMAT', [result, 'MMMM'])).toBe(month);
  });
  it('SET_LOCALE refuses an unknown locale and keeps blanks', () => {
    for (const locale of ['xx', '', 'not a language']) expect(() => call('SET_LOCALE', [at('2026-12-25T00:00:00'), locale])).toThrow(/not known/);
    expect(call('SET_LOCALE', [null, 'de'])).toBe(null);
    expect(fn('SET_LOCALE').result).toBe('dateTime');
  });
});

describe('FROMNOW and TONOW', () => {
  const now = Date.UTC(2026, 11, 25);
  it.each<[number, string]>([
    [now - 90_000, '1 minute'],
    [now - 59 * 60_000, '59 minutes'],
    [now - 25 * 3_600_000, '1 day'],
    [now - 5 * 86_400_000, '5 days'],
    [now - 40 * 86_400_000, '1 month'],
    [now - 370 * 86_400_000, '1 year'],
    [now, '0 seconds'],
    [now + 3 * 86_400_000, '3 days'],
  ])('FROMNOW at %i', (date, expected) => expect(call('FROMNOW', [new FormulaDate(date, true)], env('UTC', now))).toBe(expected));
  it.each<[number, string]>([
    [now - 90_000, '1 minute'],
    [now + 90_000, '1 minute'],
    [now, '0 seconds'],
    [now + 2 * 86_400_000, '2 days'],
    [now - 46 * 86_400_000, '1 month'],
  ])('TONOW at %i', (date, expected) => expect(call('TONOW', [new FormulaDate(date, true)], env('UTC', now))).toBe(expected));
  it('FROMNOW and TONOW run with the clock and keep blanks', () => {
    expect(fn('FROMNOW').clock).toBe('now');
    expect(fn('TONOW').clock).toBe('now');
    expect(call('FROMNOW', [null], env('UTC', now))).toBe(null);
    expect(call('TONOW', [null], env('UTC', now))).toBe(null);
  });
});

describe('DATEADD, DATETIME_DIFF, WORKDAY and WORKDAY_DIFF wiring', () => {
  it.each<[FormulaValue[], FormulaValue]>([
    [[day(2026, 12, 25), 10, 'd'], day(2027, 1, 4)],
    [[day(2026, 1, 31), 1, 'M'], day(2026, 2, 28)],
    [[at('2026-12-25T00:00:00'), 60, 'm'], at('2026-12-25T01:00:00')],
    [[day(2026, 12, 25), 1, 'day'], day(2026, 12, 26)],
    [[day(2026, 12, 25), 1, 'days'], day(2026, 12, 26)],
    [[day(2026, 12, 25), 1.9, 'days'], day(2026, 12, 26)],
  ])('DATEADD', (args, expected) => expect(call('DATEADD', args)).toEqual(expected));
  it('DATEADD declares dateTime, keeps blanks and refuses a bad unit', () => {
    expect(fn('DATEADD').result).toBe('dateTime');
    expect(call('DATEADD', [null, 1, 'days'])).toBe(null);
    expect(() => call('DATEADD', [day(2026, 12, 25), 1, 'lightyear'])).toThrow(/unit/);
  });
  it.each<[FormulaValue[], FormulaValue]>([
    [[day(2027, 1, 4), day(2026, 12, 25), 'days'], 10],
    [[day(2026, 12, 25), day(2026, 12, 24)], 86_400],
    [[day(2026, 12, 24), day(2026, 12, 25)], -86_400],
    [[at('2026-12-25T12:00:00'), at('2026-12-25T11:00:00'), 'milliseconds'], 3_600_000],
  ])('DATETIME_DIFF', (args, expected) => expect(call('DATETIME_DIFF', args)).toEqual(expected));
  it('DATETIME_DIFF keeps blanks and refuses a bad unit', () => {
    expect(call('DATETIME_DIFF', [null, day(2026, 12, 25)])).toBe(null);
    expect(() => call('DATETIME_DIFF', [day(2026, 12, 25), day(2026, 12, 24), 'x'])).toThrow(/unit/);
  });
  it('WORKDAY keeps blanks and declares a date', () => {
    expect(call('WORKDAY', [null, 1])).toBe(null);
    expect(fn('WORKDAY').result).toBe('date');
  });
  it('WORKDAY_DIFF keeps blanks', () => expect(call('WORKDAY_DIFF', [null, day(2026, 12, 25)])).toBe(null));
});
