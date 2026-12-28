import { describe, expect, it } from 'vitest';
import { dateFunctions } from '../../src/formula/functions/dates.ts';
import { dateUnitOf } from '../../src/formula/functions/dateMath.ts';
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
const at = (text: string, zone = 'UTC'): FormulaDate => new FormulaDate(Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds, true);
const plain = (text: string, zone: string): number => Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds;

describe('dateUnitOf', () => {
  it.each<[string, string | null]>([
    ['milliseconds', 'milliseconds'], ['millisecond', 'milliseconds'], ['ms', 'milliseconds'],
    ['seconds', 'seconds'], ['second', 'seconds'], ['s', 'seconds'],
    ['minutes', 'minutes'], ['minute', 'minutes'], ['m', 'minutes'], ['M', 'months'],
    ['hours', 'hours'], ['hour', 'hours'], ['h', 'hours'],
    ['days', 'days'], ['day', 'days'], ['d', 'days'],
    ['weeks', 'weeks'], ['week', 'weeks'], ['w', 'weeks'],
    ['months', 'months'], ['month', 'months'],
    ['quarters', 'quarters'], ['quarter', 'quarters'], ['Q', 'quarters'],
    ['years', 'years'], ['year', 'years'], ['y', 'years'],
    ['nonsense', null], ['', null],
  ])('dateUnitOf(%s)', (text, expected) => expect(dateUnitOf(text)).toBe(expected));
});

describe('DATEADD', () => {
  it.each<[FormulaDate, number, string, string, FormulaDate]>([
    [day(2026, 12, 25), 10, 'd', 'UTC', day(2027, 1, 4)],
    [day(2026, 1, 31), 1, 'months', 'UTC', day(2026, 2, 28)],
    [day(2024, 2, 29), 1, 'years', 'UTC', day(2025, 2, 28)],
    [day(2024, 2, 28), 1, 'days', 'UTC', day(2024, 2, 29)],
    [day(2100, 3, 1), -1, 'days', 'UTC', day(2100, 2, 28)],
    [day(2026, 12, 25), -365, 'days', 'UTC', day(2025, 12, 25)],
    [day(2026, 1, 31), 1, 'quarters', 'UTC', day(2026, 4, 30)],
    [day(2026, 12, 25), 2, 'weeks', 'UTC', day(2027, 1, 8)],
    [day(2026, 12, 25), 12, 'hours', 'UTC', at('2026-12-25T12:00:00')],
    [day(2026, 12, 25), 12, 'hours', 'Europe/Berlin', new FormulaDate(plain('2026-12-25T12:00', 'Europe/Berlin'), true)],
    [at('2026-03-28T12:00', 'Europe/Berlin'), 1, 'days', 'Europe/Berlin', new FormulaDate(plain('2026-03-29T12:00', 'Europe/Berlin'), true)],
    [at('2026-03-28T02:30', 'Europe/Berlin'), 1, 'days', 'Europe/Berlin', new FormulaDate(plain('2026-03-29T03:30', 'Europe/Berlin'), true)],
    [at('2026-10-24T02:30', 'Europe/Berlin'), 1, 'days', 'Europe/Berlin', new FormulaDate(plain('2026-10-25T02:30', 'Europe/Berlin'), true)],
    [at('2026-03-29T01:30', 'Europe/Berlin'), 1, 'hours', 'Europe/Berlin', new FormulaDate(plain('2026-03-29T03:30', 'Europe/Berlin'), true)],
    [at('2026-12-25T00:00', 'Asia/Kolkata'), 1, 'days', 'Asia/Kolkata', new FormulaDate(plain('2026-12-26T00:00', 'Asia/Kolkata'), true)],
  ])('%s plus %i %s in %s', (date, count, unit, zone, expected) => expect(call('DATEADD', [date, count, unit], env(zone))).toEqual(expected));
  it('cuts the count to a whole number and keeps the zone', () => {
    expect(call('DATEADD', [day(2026, 12, 25), 1.9, 'days'])).toEqual(day(2026, 12, 26));
    const zonedInput = new FormulaDate(plain('2026-12-25T00:00', 'Asia/Kolkata'), true, { zone: 'Asia/Kolkata' });
    const zonedResult = call('DATEADD', [zonedInput, 1, 'days'], env('Asia/Kolkata')) as FormulaDate;
    expect(zonedResult.zone).toBe('Asia/Kolkata');
  });
});

describe('DATETIME_DIFF', () => {
  it.each<[FormulaDate, FormulaDate, string | null, string, number]>([
    [day(2027, 1, 4), day(2026, 12, 25), 'days', 'UTC', 10],
    [at('2026-03-30T00:00', 'Europe/Berlin'), at('2026-03-28T00:00', 'Europe/Berlin'), 'days', 'Europe/Berlin', 2],
    [at('2026-03-29T03:30', 'Europe/Berlin'), at('2026-03-29T00:30', 'Europe/Berlin'), 'hours', 'Europe/Berlin', 2],
    [day(2026, 3, 30), day(2026, 1, 31), 'months', 'UTC', 1],
    [day(2026, 3, 31), day(2026, 1, 31), 'months', 'UTC', 2],
    [at('2026-02-15T09:00'), at('2026-01-15T10:00'), 'months', 'UTC', 0],
    [day(2026, 12, 24), day(2025, 12, 25), 'years', 'UTC', 0],
    [day(2026, 12, 25), day(2025, 12, 25), 'years', 'UTC', 1],
    [day(2026, 10, 15), day(2026, 1,15), 'quarters', 'UTC', 3],
    [at('2026-12-25T12:00:30'), at('2026-12-25T12:00:00'), null, 'UTC', 30],
    [at('2026-12-25T12:00:00'), at('2026-12-25T12:00:30'), null, 'UTC', -30],
    [day(2026, 12, 25), day(2026, 12, 12), 'weeks', 'UTC', 1],
    [day(2026, 12, 12), day(2026, 12, 25), 'weeks', 'UTC', -1],
    [at('2026-12-25T12:00'), at('2026-12-24T00:00'), 'days', 'UTC', 1],
    [at('2026-12-24T00:00'), at('2026-12-25T12:00'), 'days', 'UTC', -1],
  ])('%s minus %s in %s', (a, b, unit, zone, expected) => {
    const args: FormulaValue[] = unit === null ? [a, b] : [a, b, unit];
    expect(call('DATETIME_DIFF', args, env(zone))).toEqual(expected);
  });
});

describe('WORKDAY', () => {
  it.each<[FormulaDate, number, FormulaValue | null, FormulaDate]>([
    [day(2026, 12, 25), 1, null, day(2026, 12, 28)],
    [day(2026, 12, 25), 0, null, day(2026, 12, 25)],
    [day(2026, 12, 28), -3, null, day(2026, 12, 23)],
    [day(2026, 12, 26), 1, null, day(2026, 12, 28)],
    [day(2026, 12, 24), 2, '2026-12-25', day(2026, 12, 29)],
    [day(2026, 12, 24), 2, ['2026-12-25'], day(2026, 12, 29)],
    [day(2026, 12, 24), 2, '2026-12-25, 2026-12-26', day(2026, 12, 29)],
    [day(2026, 12, 23), 2, '2026-12-24, 2026-12-25', day(2026, 12, 29)],
    [day(2026, 12, 25), 1_000_000, null, new FormulaDate(Temporal.PlainDate.from('2026-12-25').add({ days: 1_400_000 }).toZonedDateTime('UTC').epochMilliseconds, false)],
    [day(2026, 12, 25), -1_000_000, null, new FormulaDate(Temporal.PlainDate.from('2026-12-25').add({ days: -1_400_000 }).toZonedDateTime('UTC').epochMilliseconds, false)],
  ])('WORKDAY %s by %i', (date, days, holidays, expected) => expect(call('WORKDAY', holidays === null ? [date, days] : [date, days, holidays])).toEqual(expected));
  it('keeps the locale and zone of the start', () => {
    const start = new FormulaDate(Date.UTC(2026, 11, 25), true, { zone: 'Asia/Kolkata', locale: 'de' });
    const result = call('WORKDAY', [start, 1]) as FormulaDate;
    expect(result.zone).toBe('Asia/Kolkata');
    expect(result.locale).toBe('de');
    expect(result.hasTime).toBe(false);
  });
});

describe('WORKDAY_DIFF', () => {
  it.each<[FormulaDate, FormulaDate, FormulaValue | null, number]>([
    [day(2026, 12, 25), day(2026, 12, 28), null, 2],
    [day(2026, 12, 28), day(2027, 1, 1), null, 5],
    [day(2026, 12, 28), day(2027, 1, 3), null, 5],
    [day(2026, 12, 28), day(2026, 12, 25), null, -2],
    [day(2026, 12, 25), day(2026, 12, 25), null, 1],
    [day(2026, 12, 26), day(2026, 12, 26), null, 0],
    [day(2026, 12, 25), day(2026, 12, 29), '2026-12-28', 2],
    [day(2026, 12, 25), day(2026, 12, 29), ['2026-12-26', '2026-12-27'], 3],
  ])('WORKDAY_DIFF %s to %s', (a, b, holidays, expected) => {
    expect(call('WORKDAY_DIFF', holidays === null ? [a, b] : [a, b, holidays])).toEqual(expected);
  });
});
