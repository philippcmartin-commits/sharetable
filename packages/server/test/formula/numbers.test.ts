import { describe, expect, it } from 'vitest';
import type { CellError } from '@sharetable/shared';
import { FormulaDate, FormulaError } from '../../src/formula/values.ts';
import type { FormulaEnv, FormulaValue } from '../../src/formula/values.ts';
import { numberFunctions } from '../../src/formula/functions/numbers.ts';
import { roundingFunctions } from '../../src/formula/functions/rounding.ts';
import { totalFunctions } from '../../src/formula/functions/totals.ts';

const env: FormulaEnv = { nowMs: 1_800_000_000_000, timeZone: 'UTC' };
const call = (name: string, args: readonly FormulaValue[]): FormulaValue => {
  const fn = [...numberFunctions, ...roundingFunctions, ...totalFunctions].find((candidate) => candidate.name === name);
  if (!fn) throw new Error(`no function ${name}`);
  if (args.length < fn.minArgs) throw new Error(`${name} needs at least ${fn.minArgs} arguments`);
  if (fn.maxArgs !== null && args.length > fn.maxArgs) throw new Error(`${name} takes at most ${fn.maxArgs} arguments`);
  return fn.run!(args, env);
};

describe('ABS', () => {
  it.each<[FormulaValue, number]>([
    [5, 5], [-5, 5], [0, 0], [null, 0], ['', 0],
    ['-3.5', 3.5], [true, 1], [[-2], 2],
  ])('ABS(%o) is %o', (value, expected) => expect(call('ABS', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    ['x', 'ERROR'], [[1, 2], 'ERROR'],
  ])('ABS(%o) throws %s', (value, code) => expect(() => call('ABS', [value])).toThrow(expect.objectContaining({ code })));
});

describe('INT', () => {
  it.each<[FormulaValue, number]>([
    [3.9, 3], [-1.5, -2], [0, 0], [null, 0], ['', 0], ['2.7', 2], [[-0.5], -1],
  ])('INT(%o) is %o', (value, expected) => expect(call('INT', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    ['x', 'ERROR'],
  ])('INT(%o) throws %s', (value, code) => expect(() => call('INT', [value])).toThrow(expect.objectContaining({ code })));
});

describe('SQRT', () => {
  it.each<[FormulaValue, number]>([
    [9, 3], [0, 0], [1, 1], [4, 2], [0.25, 0.5], [null, 0], ['', 0], [[16], 4],
  ])('SQRT(%o) is %o', (value, expected) => expect(call('SQRT', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    [-4, 'NAN'], ['-4', 'NAN'], ['x', 'ERROR'],
  ])('SQRT(%o) throws %s', (value, code) => expect(() => call('SQRT', [value])).toThrow(expect.objectContaining({ code })));
});

describe('EXP', () => {
  it.each<[FormulaValue, number]>([
    [0, 1], [1, 2.718281828459045], [-1, 0.36787944117144233], [2, 7.38905609893065],
    [null, 1], ['', 1], [['2'], 7.38905609893065],
  ])('EXP(%o) is %o', (value, expected) => expect(call('EXP', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    [1000, 'NAN'], ['x', 'ERROR'],
  ])('EXP(%o) throws %s', (value, code) => expect(() => call('EXP', [value])).toThrow(expect.objectContaining({ code })));
});

describe('LOG', () => {
  it.each<[FormulaValue, number]>([
    [100, 2], [1, 0], [10, 1], [10000, 4], [1000, 3], [0.1, -1],
  ])('LOG(%o) is %o', (value, expected) => expect(call('LOG', [value])).toBe(expected));
  it.each<[[FormulaValue, FormulaValue], number]>([
    [[8, 2], 3], [[1024, 2], 10], [[4, 2], 2], [[100, 10], 2], [[1, 2], 0], [[125, 5], 3],
  ])('LOG(%o) is %o', (args, expected) => expect(call('LOG', args)).toBe(expected));
  it.each<[FormulaValue[], CellError['error']]>([
    [[0], 'NAN'], [[-1], 'NAN'], [[null], 'NAN'], [[''], 'NAN'], [['x'], 'ERROR'],
    [[100, 1], 'DIV_ZERO'], [[100, -2], 'NAN'], [[100, 0], 'NAN'],
  ])('LOG(%o) throws %s', (args, code) => expect(() => call('LOG', args)).toThrow(expect.objectContaining({ code })));
});

describe('POWER', () => {
  it.each<[[FormulaValue, FormulaValue], number]>([
    [[2, 3], 8], [[3, 2], 9], [[2, 0.5], 1.4142135623730951], [[4, -1], 0.25],
    [[0, 0], 1], [[null, 2], 0], [[2, ''], 1], [['2', [3]], 8],
  ])('POWER(%o) is %o', (args, expected) => expect(call('POWER', args)).toBe(expected));
  it.each<[[FormulaValue, FormulaValue], CellError['error']]>([
    [[0, -1], 'NAN'], [[-8, 0.5], 'NAN'], [['x', 2], 'ERROR'],
  ])('POWER(%o) throws %s', (args, code) => expect(() => call('POWER', args)).toThrow(expect.objectContaining({ code })));
});

describe('MOD', () => {
  it.each<[[FormulaValue, FormulaValue], number]>([
    [[7, 3], 1], [[-7, 3], 2], [[7, -3], -2], [[0, 5], 0], [[4.5, 2], 0.5],
    [[-6, 3], 0], [[1e20, 3], 1], [[null, 3], 0], [[5, '3'], 2],
  ])('MOD(%o) is %o', (args, expected) => expect(call('MOD', args)).toBe(expected));
  it.each<[[FormulaValue, FormulaValue], CellError['error']]>([
    [[5, 0], 'DIV_ZERO'], [[5, ''], 'DIV_ZERO'], [['x', 3], 'ERROR'],
  ])('MOD(%o) throws %s', (args, code) => expect(() => call('MOD', args)).toThrow(expect.objectContaining({ code })));
});

describe('ROUND', () => {
  it.each<[FormulaValue, FormulaValue, number]>([
    [1.005, 2, 1.01], [2.675, 2, 2.68], [1.45, 1, 1.5], [8.325, 2, 8.33],
    [-2.5, 0, -3], [2.5, 0, 3], [-1.5, 0, -2], [0.5, 0, 1],
    [1234, -2, 1200], [1250, -2, 1300], [95, -1, 100], [499, -3, 0], [600, -3, 1000],
    [3.14159, 3, 3.142], [3.14, 5, 3.14], [1.25, 1, 1.3], [0.999, 1, 1], [9.99, 1, 10],
    [null, 2, 0], ['', 2, 0], [2.5, '', 3], ['2.55', 1, 2.6], [['2.55'], 1, 2.6],
    [1e21, -21, 1e21], [1.234, 2.9, 1.23],
  ])('ROUND(%o, %o) is %o', (value, digits, expected) => expect(call('ROUND', [value, digits])).toBe(expected));
  it.each<[FormulaValue, number]>([
    [1.5, 2], [2.4, 2], [-1.5, -2],
  ])('ROUND(%o) is %o', (value, expected) => expect(call('ROUND', [value])).toBe(expected));
  it.each<[FormulaValue, FormulaValue, CellError['error']]>([
    ['x', 2, 'ERROR'], [1.5, 'x', 'ERROR'],
  ])('ROUND(%o, %o) throws %s', (value, digits, code) => expect(() => call('ROUND', [value, digits])).toThrow(expect.objectContaining({ code })));
});

describe('ROUNDUP', () => {
  it.each<[FormulaValue, FormulaValue, number]>([
    [1.01, 1, 1.1], [-1.01, 1, -1.1], [1.5, 0, 2], [1.5, 1, 1.5],
    [1234, -2, 1300], [1200, -2, 1200], [1.001, 2, 1.01], [0, 0, 0],
    [1e-7, 3, 0.001], [null, 0, 0], [0.5, -1, 10],
  ])('ROUNDUP(%o, %o) is %o', (value, digits, expected) => expect(call('ROUNDUP', [value, digits])).toBe(expected));
  it.each<[FormulaValue, FormulaValue, CellError['error']]>([
    ['x', 2, 'ERROR'],
  ])('ROUNDUP(%o, %o) throws %s', (value, digits, code) => expect(() => call('ROUNDUP', [value, digits])).toThrow(expect.objectContaining({ code })));
});

describe('ROUNDDOWN', () => {
  it.each<[FormulaValue, FormulaValue, number]>([
    [1.99, 1, 1.9], [-1.99, 1, -1.9], [1.9, 0, 1], [1234, -2, 1200],
    [1.05, 1, 1], [-2.5, 0, -2], [null, 0, 0],
  ])('ROUNDDOWN(%o, %o) is %o', (value, digits, expected) => expect(call('ROUNDDOWN', [value, digits])).toBe(expected));
  it.each<[FormulaValue, FormulaValue, CellError['error']]>([
    ['x', 2, 'ERROR'],
  ])('ROUNDDOWN(%o, %o) throws %s', (value, digits, code) => expect(() => call('ROUNDDOWN', [value, digits])).toThrow(expect.objectContaining({ code })));
});

describe('CEILING', () => {
  it.each<[FormulaValue, FormulaValue, number]>([
    [1.1, 0.1, 1.1], [0.3, 0.1, 0.3], [0.9, 0.3, 0.9], [1.11, 0.1, 1.2],
    [4.2, 0.5, 4.5], [7, 3, 9], [-2.5, 1, -2], [-1.05, 0.1, -1],
    [-0.5, 1, 0], [-7, 3, -6], [-7, -3, -9], [0, -2, 0],
  ])('CEILING(%o, %o) is %o', (value, step, expected) => expect(call('CEILING', [value, step])).toBe(expected));
  it.each<[FormulaValue, number]>([
    [7, 7], [0.3, 1], [2.5, 3], [-2.5, -2],
  ])('CEILING(%o) is %o', (value, expected) => expect(call('CEILING', [value])).toBe(expected));
  it.each<[FormulaValue, FormulaValue, CellError['error']]>([
    [5, 0, 'DIV_ZERO'], [0, 0, 'DIV_ZERO'], [5, -1, 'ERROR'],
  ])('CEILING(%o, %o) throws %s', (value, step, code) => expect(() => call('CEILING', [value, step])).toThrow(expect.objectContaining({ code })));
});

describe('FLOOR', () => {
  it.each<[FormulaValue, FormulaValue, number]>([
    [1.1, 0.1, 1.1], [0.3, 0.1, 0.3], [4.2, 0.5, 4], [7, 3, 6],
    [-2.5, 1, -3], [-1.05, 0.1, -1.1], [-7, 3, -9], [-7, -3, -6], [0, -2, 0],
  ])('FLOOR(%o, %o) is %o', (value, step, expected) => expect(call('FLOOR', [value, step])).toBe(expected));
  it.each<[FormulaValue, number]>([
    [0.3, 0], [3.6, 3], [-3.6, -4],
  ])('FLOOR(%o) is %o', (value, expected) => expect(call('FLOOR', [value])).toBe(expected));
  it.each<[FormulaValue, FormulaValue, CellError['error']]>([
    [5, 0, 'DIV_ZERO'], [5, -1, 'ERROR'],
  ])('FLOOR(%o, %o) throws %s', (value, step, code) => expect(() => call('FLOOR', [value, step])).toThrow(expect.objectContaining({ code })));
});

describe('EVEN', () => {
  it.each<[FormulaValue, number]>([
    [0, 0], [1, 2], [3, 4], [2, 2], [-1, -2], [-3, -4], [1.5, 2], [-1.5, -2],
    [null, 0], ['', 0], ['2.5', 4],
  ])('EVEN(%o) is %o', (value, expected) => expect(call('EVEN', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    ['x', 'ERROR'],
  ])('EVEN(%o) throws %s', (value, code) => expect(() => call('EVEN', [value])).toThrow(expect.objectContaining({ code })));
});

describe('ODD', () => {
  it.each<[FormulaValue, number]>([
    [0, 1], [1, 1], [2, 3], [-2, -3], [-1, -1], [1.5, 3], [-0.5, -1], [null, 1], ['2', 3],
  ])('ODD(%o) is %o', (value, expected) => expect(call('ODD', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    ['x', 'ERROR'],
  ])('ODD(%o) throws %s', (value, code) => expect(() => call('ODD', [value])).toThrow(expect.objectContaining({ code })));
});

describe('VALUE', () => {
  it.each<[FormulaValue, number | null]>([
    ['1,234.50', 1234.5], ['$1,234.50', 1234.5], ['50%', 0.5], ['-3', -3], [' 7 ', 7],
    ['-$5', -5], ['€12.30', 12.3], [5, 5], [null, null], [[1], 1], ['33.3%', 0.333], ['1,234,567', 1234567],
    ['10 Hrs', 10], ['12abc', 12], ['Plan A, $1,200.50 a month', 1200.5], ['No. 5', 5], ['.5', 0.5], ['about .5 h', 0.5], ['30 minutes.', 30], ['minus -3 °C', -3],
  ])('VALUE(%o) is %o', (value, expected) => expect(call('VALUE', [value])).toBe(expected));
  it.each<[FormulaValue, CellError['error']]>([
    ['', 'ERROR'], ['abc', 'ERROR'], [true, 'ERROR'], ['3 of 5', 'ERROR'], ['1k', 'ERROR'], ['2 MB', 'ERROR'], ['1:30', 'ERROR'], ['2026-12-25', 'ERROR'], ['30-hour plan', 'ERROR'], ['A.5', 'ERROR'], ['1e5', 'ERROR'], [[1, 2], 'ERROR'], ['1,5', 'ERROR'], ['1.234,50', 'ERROR'],
  ])('VALUE(%o) throws %s', (value, code) => expect(() => call('VALUE', [value])).toThrow(expect.objectContaining({ code })));
});

describe('SUM', () => {
  it.each<[FormulaValue[], number]>([
    [[1, 2, 3], 6], [[1, [2, 3]], 6], [[[1, [2, 3]]], 6], [[null, 5], 5],
    [[''], 0], [['x'], 0], [[true, false, 5], 6], [['7', 3], 10], [['x', 3], 3],
    [[2.5, 3.5], 6], [[1, null, 2], 3],
  ])('SUM(%o) is %o', (args, expected) => expect(call('SUM', args)).toBe(expected));
});

describe('AVERAGE', () => {
  it.each<[FormulaValue[], number | null]>([
    [[1, 2, 3], 2], [[null, 4, 8], 6], [['x', 5], 5], [['5', 10], 7.5],
    [[true, 3], 3], [[2, 4, 6], 4], [[1], 1], [['', null, 'x'], null], [[null], null],
  ])('AVERAGE(%o) is %o', (args, expected) => expect(call('AVERAGE', args)).toBe(expected));
});

describe('MAX and MIN', () => {
  it.each<[FormulaValue[], number | null]>([
    [[1, 5, 3], 5], [[[7, 2], 4], 7], [[null, ''], null], [['9', 3], 9],
    [['x', 2], 2], [[true, 3], 3], [[-1, -5], -1], [[3], 3],
  ])('MAX(%o) is %o', (args, expected) => expect(call('MAX', args)).toBe(expected));
  it.each<[FormulaValue[], number | null]>([
    [[1, 5, 3], 1], [[[7, 2], 4], 2], [[null, ''], null], [['9', 30], 9],
    [['x', 2], 2], [[false, 3], 3], [[-1, -5], -5],
  ])('MIN(%o) is %o', (args, expected) => expect(call('MIN', args)).toBe(expected));
});

describe('COUNT, COUNTA and COUNTALL', () => {
  it.each<[FormulaValue[], number]>([
    [[1, 2, 3], 3], [[1, [2, 'x', 3]], 3], [[null, ''], 0], [['5', 5], 1],
    [[true, 5], 1], [[null, 1], 1],
  ])('COUNT(%o) is %o', (args, expected) => expect(call('COUNT', args)).toBe(expected));
  it.each<[FormulaValue[], number]>([
    [[1, 'a', null], 2], [[1, 'x', 0, false], 4], [['', null], 0], [[0], 1], [[[], 1], 1],
  ])('COUNTA(%o) is %o', (args, expected) => expect(call('COUNTA', args)).toBe(expected));
  it.each<[FormulaValue[], number]>([
    [[1, null, 'x'], 3], [[1, '', true], 3], [[null, null], 2], [[1, [2, null]], 3],
  ])('COUNTALL(%o) is %o', (args, expected) => expect(call('COUNTALL', args)).toBe(expected));
});

it('MAX and MIN compare dates by their moment, but only if all entries are dates', () => {
  const [early, late] = [new FormulaDate(Date.parse('2026-12-24'), false), new FormulaDate(Date.parse('2026-12-24T10:00:00Z'), true)];
  expect(call('MAX', [early, [late, null]])).toBe(late);
  expect(call('MIN', [late, early])).toBe(early);
  expect(call('MAX', [early, 3])).toBe(3);
});
it('a text beyond every number is none', () => expect(() => call('ABS', ['1e999'])).toThrow(FormulaError));
