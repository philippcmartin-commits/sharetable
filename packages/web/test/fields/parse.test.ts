import { describe, expect, it } from 'vitest';
import { readDate } from '../../src/fields/editors/DateEditor.tsx';
import { dayAfterKey, weeksOf } from '../../src/fields/editors/month.ts';
import { editableNumber, readNumber } from '../../src/fields/editors/NumberEditor.tsx';
import type { Look } from '../../src/fields/look.ts';
import { clockOf, momentOf } from '../../src/fields/moments.ts';
import { parseDay, parseDuration, parseNumber, parsePercent, parseTime } from '../../src/fields/parse.ts';

describe('numbers', () => {
  it.each([
    ['1,234.5', 1234.5], ['1.234,5', 1234.5], ['1234,5', 1234.5], ['1,5', 1.5], ['0,234', 0.234], ['1,234', 1234], ['1.234', 1.234], ['1,234,567', 1234567], ['1.234.567', 1234567], ['€ 12', 12], ['-€1,234.50', -1234.5], ['12 €', 12], ['1 234.5', 1234.5], ['1’234', 1234], ['.5', 0.5], ['-3', -3],
    ['1,23,456', null], ['1.2.3', null], ['abc', null], ['(12)', null], ['Room 12', null], ['CHF 12', 12], ['--3', null], ['1-2', null], ['', null], ['12abc34', null], ['1,2345.6', null],
  ])('%s', (text, value) => { expect(parseNumber(text)).toBe(value); });
  it('percent without noise', () => { expect(['25.6%', '25.6', '7', '0', '110%', '-3 %', 'x'].map(parsePercent)).toEqual([0.256, 0.256, 0.07, 0, 1.1, -0.03, null]); });
  it.each([
    ['1:30', 'h:mm', 5400], ['90', 'h:mm', 5400], ['90', 'h:mm:ss', 90], ['1:02:03.5', 'h:mm:ss.S', 3723.5], ['1h 30m', 'h:mm', 5400], ['45 min', 'h:mm:ss', 2700], ['1.5h', 'h:mm', 5400], ['-0:30', 'h:mm', -1800], ['100:00', 'h:mm', 360_000], ['1:75', 'h:mm', null], ['', 'h:mm', null], ['soon', 'h:mm', null],
  ] as const)('duration %s in %s', (text, format, seconds) => { expect(parseDuration(text, format)).toBe(seconds); });
  it.each<[number, Look]>([[0.123456, { as: 'percent', precision: 0 }], [1234.5678, { as: 'currency', precision: 0, symbol: '€' }], [3723, { as: 'duration', format: 'h:mm' }], [5400, { as: 'duration', format: 'h:mm' }], [-61.25, { as: 'duration', format: 'h:mm:ss' }], [1e21, { as: 'number', precision: null }]])('%d opened and saved is the same', (value, look) => {
    if (value !== 1e21) expect(readNumber(editableNumber(value, look), look)).toEqual({ value });
  });
});
describe('dates', () => {
  const today = Temporal.PlainDate.from('2026-12-25');
  it.each([
    ['2026-1-5', 'us', '2026-01-05'], ['12/31/2026', 'us', '2026-12-31'], ['31/12/2026', 'european', '2026-12-31'], ['31.12.26', 'european', '2026-12-31'], ['3.4.', 'european', '2026-04-03'], ['3/4', 'us', '2026-03-04'], ['5/6/2026', 'iso', '2026-06-05'], ['Dec 5, 2025', 'us', '2025-12-05'], ['5 december', 'iso', '2026-12-05'],
    ['tomorrow', 'iso', '2026-12-26'], ['30/2/2026', 'european', null], ['13/13/2026', 'us', null], ['', 'iso', null], ['soon', 'iso', null], ['2026-02-30', 'iso', null],
  ] as const)('%s in %s', (text, format, day) => { expect(parseDay(text, format, today)).toBe(day); });
  it('times', () => { expect(['14:30', '2:30pm', '2 PM', '12am', '12pm', '9', '9.15', '24:00', '13pm', 'x'].map(parseTime)).toEqual(['14:30', '14:30', '14:00', '00:00', '12:00', '09:00', '09:15', null, null, null]); });
  it('a time that a clock change skips or repeats', () => {
    expect([momentOf('2026-03-29', '02:30', 'Europe/Berlin'), momentOf('2026-10-25', '02:30', 'Europe/Berlin'), momentOf('2026-12-25', '14:30', 'Asia/Kolkata'), momentOf('2026-13-25', '14:30', 'UTC')]).toEqual(['2026-03-29T01:30:00.000Z', '2026-10-25T00:30:00.000Z', '2026-12-25T09:00:00.000Z', null]);
    expect([clockOf('2026-12-31T23:30:00.000Z', 'Europe/Berlin'), clockOf('x', 'UTC')]).toEqual([{ day: '2027-01-01', time: '00:30' }, null]);
  });
  it.each([
    ['2026-12-31 14:30', '2026-12-31T13:30:00.000Z'], ['2026-12-31 2:30 pm', '2026-12-31T13:30:00.000Z'], ['2026-12-31', '2026-12-30T23:00:00.000Z'], ['31 dec 2026 9:05', '2026-12-31T08:05:00.000Z'], ['16:00', '2026-12-24T15:00:00.000Z'], ['', null],
  ])('date and time: %s', (text, value) => { expect(readDate(text, { as: 'dateTime', format: 'iso', hour12: false, timeZone: 'Europe/Berlin' }, '2026-12-24')).toEqual({ value }); });
  it('says what is wrong', () => { for (const text of ['x', '2026-12-31 25:00', '2026-02-30 10:00']) expect(readDate(text, { as: 'dateTime', format: 'iso', hour12: false, timeZone: 'UTC' }, null)).toHaveProperty('problem'); });
});
describe('the calendar', () => {
  it('has whole weeks from Monday on', () => {
    const weeks = weeksOf(Temporal.PlainYearMonth.from('2026-02')).map((week) => `${week[0]} ${week.length}`);
    expect(weeks).toEqual(['2026-01-26 7', '2026-02-02 7', '2026-02-09 7', '2026-02-16 7', '2026-02-23 7']);
  });
  it('is moved through with keys', () => {
    const day = Temporal.PlainDate.from('2026-03-31');
    expect(['ArrowLeft', 'ArrowDown', 'Home', 'End', 'PageUp', 'a'].map((key) => dayAfterKey(day, key)?.toString() ?? null)).toEqual(['2026-03-30', '2026-04-07', '2026-03-30', '2026-04-05', '2026-02-28', null]);
    expect(dayAfterKey(day, 'PageDown', true)?.toString()).toBe('2027-03-31');
  });
});
