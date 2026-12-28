import { describe, expect, it } from 'vitest';
import { suggestType } from '../../src/csv/guessTypes.ts';
import { WritingFinder, decimalOfOthers, isDayUnclear, precisionOf, readable, settled, writingOf } from '../../src/csv/writing.ts';

describe('writingOf', () => {
  it.each<[string[], ',' | '.' | null]>([
    [['1.234,56', '7'], ','], [['1,234.56'], '.'], [['1,5'], ','], [['1.5'], '.'], [['1,234'], null], [['1.234'], null], [['1.234.567'], ','], [['1,234,567'], '.'],
    [['0,125'], ','], [['0.125'], '.'], [['1,5', '1.5'], null], [['12', ''], null], [['1.234', '9,75'], ','], [['31.12.2025'], null], [['a.b', '1,2,x'], null],
    [['1234.567'], '.'], [['1 234,567'], ','], [['52.520 €'], null], [['12,5 €'], ','], [['CHF 1.50'], '.'],
  ])('decimals of %j', (values, decimal) => { expect(writingOf(values).decimal).toBe(decimal); });
  it.each<[string[], boolean | null]>([[['31/12/2025', '01/02/2025'], true], [['12/31/2025'], false], [['01/02/2025'], null], [['31/12/2025', '12/31/2025'], null], [['31.12.2025'], null],
    [['01-02-2025', '12-31-2025'], false], [['31-12-2025'], true], [['01-02-2025', '03-04-2025'], null]])(
    'days of %j', (values, dayFirst) => { expect(writingOf(values).dayFirst).toBe(dayFirst); });
});
it('takes a semicolon between the values as a sign', () => {
  expect(settled({ decimal: null, dayFirst: null }, ';')).toEqual({ decimal: ',', dayFirst: true });
  expect(settled({ decimal: null, dayFirst: false }, ',')).toEqual({ decimal: '.', dayFirst: false });
  expect(settled({ decimal: '.', dayFirst: false }, ';')).toEqual({ decimal: '.', dayFirst: false });
});
describe('readable', () => {
  const [comma, dot] = [{ decimal: ',', dayFirst: true }, { decimal: '.', dayFirst: false }] as const;
  it.each([
    ['1.234,56', '1234.56'], ['-1.234.567,5', '-1234567.5'], ['1.234', '1234'], ['7', '7'], ['+3,5', '3.5'], ['1 234,5', '1234.5'], ['12,5 €', '12.5 €'], ['€ 12,5', '€ 12.5'], ['1.23', '1.23'], ['1,2,3', '1,2,3'], ['abc', 'abc'], ['', ''],
  ])('%j with a comma for decimals: %j', (value, expected) => { expect(readable('number', value, comma)).toBe(expected); });
  it.each([['1,234.56', '1234.56'], ['.5', '.5'], ['1,5', '1,5'], ['12.5%', '12.5%']])('%j with a dot: %j', (value, expected) => { expect(readable('number', value, dot)).toBe(expected); });
  it.each([
    ['date', '31.12.2025', '2025-12-31'], ['date', '1/2/2025', '2025-02-01'], ['date', '2025-12-31', '2025-12-31'], ['date', '31.12.2025 14:30', '31.12.2025 14:30'],
    ['dateTime', '1.2.2025 9:05', '2025-02-01T09:05'], ['dateTime', '31.12.2025, 14:30:15', '2025-12-31T14:30:15'], ['text', '1,5', '1,5'],
  ] as const)('%s %j: %j', (type, value, expected) => { expect(readable(type, value, comma)).toBe(expected); });
  it('puts the month first where it is written so', () => { expect(readable('date', '1/2/2025', dot)).toBe('2025-01-02'); });
  it('reads lines like strokes, and dots always with the day first', () => { expect(['1-2-2025', '1.2.2025'].map((value) => readable('date', value, dot))).toEqual(['2025-01-02', '2025-02-01']); });
  it.each(['1/2/2025', '1-2-2025'])('leaves %s, which can be two days', (value) => { expect(readable('date', value, { decimal: '.', dayFirst: null })).toBe(value); });
});
it.each<[string[], boolean]>([
  [['01-02-2025', '03-04-2025'], true], [['01/02/2025', ''], true], [['01-02-2025', '12-31-2025'], false], [['13/02/2025', '01/02/2025'], false], [['01.02.2025'], false], [['2025-01-02'], false], [['31/12/2025', '12/31/2025'], true], [[], false],
])('asks about %j: %s', (values, isAsked) => { expect(isDayUnclear(values)).toBe(isAsked); });
const finderFor = (...values: string[]): WritingFinder => { const finder = new WritingFinder(); for (const value of values) finder.add(value); return finder; };
it.each<[string[], string | null]>([
  [['52.520', '48.137'], '52.520'], [['1,234', '7'], '1,234'], [['2.000', '1.500'], '1.500'], [['52.520 €'], '52.520 €'], [['-1.234'], '-1.234'],
  [['52.520', '48.1'], null], [['52.520', '1.234,5'], null], [['0.125'], null], [['1234.567'], null], [['1.234.567', '1.234'], null], [['7', 'x.123'], null], [['192.168.100.200'], null], [[], null], [['1.234', '1,5', '1.5'], '1.234'],
])('asks what the numbers of %j mean: %s', (values, example) => { expect(finderFor(...values).openNumber).toBe(example); });
it('takes the sign of the other columns before that of the separator, if they agree', () => {
  const open = finderFor('52.520');
  expect(decimalOfOthers([open, finderFor('1.5'), finderFor('x')])).toBe('.');
  expect(decimalOfOthers([open, finderFor('1.5'), finderFor('1,5')])).toBeNull();
  // Several groups say nothing about decimals: it can be the address of a computer.
  expect(decimalOfOthers([open, finderFor('192.168.100.200')])).toBeNull();
  expect(settled(open.writing, ';', '.').decimal).toBe('.');
  expect(settled(open.writing, ';', null).decimal).toBe(',');
});
it('cuts what is smaller than a millisecond', () => {
  expect(readable('dateTime', '2026-01-02 10:00:00.123456', { decimal: '.', dayFirst: null })).toBe('2026-01-02 10:00:00.123');
  expect(readable('dateTime', '2026-01-02T10:00:00.1234567890+01:00', { decimal: '.', dayFirst: null })).toBe('2026-01-02T10:00:00.123+01:00');
});
it('counts digits', () => { expect(precisionOf(['1,5', '2,125', '3', 'x'], { decimal: ',', dayFirst: null })).toBe(3); expect(precisionOf([], { decimal: '.', dayFirst: null })).toBe(0); });
it('suggests types for such columns', () => {
  expect(suggestType(['1.234,56', '3,5'], { decimal: ',', dayFirst: null })).toBe('number');
  expect(suggestType(['31.12.2025', '1.1.2026'])).toBe('date');
  expect(suggestType(['1/2/2025', '3/4/2025'])).toBe('text');
  expect(suggestType(['01234', '04109'], { decimal: ',', dayFirst: null })).toBe('text');
});
