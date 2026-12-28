import { describe, expect, it } from 'vitest';
import { FormulaDate } from '../../src/formula/values.ts';
import type { FormulaEnv, FormulaValue } from '../../src/formula/values.ts';
import { listFunctions } from '../../src/formula/functions/lists.ts';

const env: FormulaEnv = { nowMs: 1_800_000_000_000, timeZone: 'UTC' };
const call = (name: string, args: readonly FormulaValue[]): FormulaValue => {
  const fn = listFunctions.find((candidate) => candidate.name === name);
  if (!fn) throw new Error(`no function ${name}`);
  if (args.length < fn.minArgs) throw new Error(`${name} needs at least ${fn.minArgs} arguments`);
  if (fn.maxArgs !== null && args.length > fn.maxArgs) throw new Error(`${name} takes at most ${fn.maxArgs} arguments`);
  if (fn.runLazy) return fn.runLazy(args.map((value) => () => value), env);
  return fn.run!(args, env);
};

describe('ARRAYJOIN', () => {
  it.each<[FormulaValue[], string]>([
    [[['a', 'b', 'c']], 'a, b, c'], [[['a', 'b'], '-'], 'a-b'], [[['a', null, 'b'], '-'], 'a--b'],
    [['x'], 'x'], [[null], ''], [[''], ''], [[[1, true, 'a']], '1, 1, a'],
    [[[], ''], ''], [[[['a', 'b'], 'c']], 'a, b, c'], [[['a', 'b'], null], 'ab'],
  ])('ARRAYJOIN(%o) is %o', (args, expected) => expect(call('ARRAYJOIN', args)).toBe(expected));
  it('keeps a text of 100,000 characters', () => {
    const text = call('ARRAYJOIN', [Array(10_000).fill('eight___')]) as string;
    expect(text.length).toBe(99_998);
  });
  it('refuses a text longer than 100,000 characters', () => {
    expect(() => call('ARRAYJOIN', [Array(10_000).fill('nine_____')])).toThrow(expect.objectContaining({ code: 'ERROR' }));
  });
});

describe('ARRAYUNIQUE', () => {
  const day = (ms: number, hasTime = false): FormulaDate => new FormulaDate(ms, hasTime);
  it.each<[FormulaValue, FormulaValue[]]>([
    [[1, 2, 2, 3], [1, 2, 3]], [['a', 'a', 'b'], ['a', 'b']], [[null, '', 'a', null], [null, 'a']],
    [5, [5]], [null, []], [[1, '1', true], [1, '1', true]], [[[1], 1], [1]],
    [[true, false, true], [true, false]], [[day(100), day(100), day(100, true)], [day(100), day(100, true)]],
  ])('ARRAYUNIQUE(%o) is %o', (value, expected) => expect(call('ARRAYUNIQUE', [value])).toEqual(expected));
  it('stays fast for a list of the longest length', () => {
    const list = Array.from({ length: 10_000 }, (_, index) => index % 1000);
    const started = performance.now();
    const unique = call('ARRAYUNIQUE', [list]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(unique).toHaveLength(1000);
  });
});

describe('ARRAYCOMPACT', () => {
  it.each<[FormulaValue, FormulaValue[]]>([
    [[1, null, 'a', '', 0], [1, 'a', 0]], [[null, null], []], [null, []], ['', []],
    [5, [5]], [[false, 0], [false, 0]], [[[], 1], [1]],
  ])('ARRAYCOMPACT(%o) is %o', (value, expected) => expect(call('ARRAYCOMPACT', [value])).toEqual(expected));
});

describe('ARRAYFLATTEN', () => {
  it.each<[FormulaValue[], FormulaValue[]]>([
    [[[1, [2, 3]], [4]], [1, 2, 3, 4]], [[1, 2, 3], [1, 2, 3]], [[null, [1]], [1]],
    [[[1, null, 2]], [1, null, 2]], [[[null]], [null]], [['a', ''], ['a']],
  ])('ARRAYFLATTEN(%o) is %o', (args, expected) => expect(call('ARRAYFLATTEN', args)).toEqual(expected));
});

describe('ARRAYSLICE', () => {
  it.each<[FormulaValue[], FormulaValue[]]>([
    [[['a', 'b', 'c'], 2, 3], ['b', 'c']], [[['a', 'b', 'c'], -1], ['c']],
    [[['a', 'b', 'c'], 2], ['b', 'c']], [[['a', 'b', 'c'], 1, -1], ['a', 'b', 'c']],
    [[['a', 'b', 'c'], 1, -2], ['a', 'b']], [[['a', 'b', 'c'], -3, -1], ['a', 'b', 'c']],
    [[['a', 'b'], 5], []], [[['a', 'b'], 2, 1], []], [[5, 1], [5]], [[null, 1], []],
    [[['a', 'b', 'c'], '2', 3], ['b', 'c']], [[['a', 'b', 'c'], 0, 2], ['a', 'b']], [[['a', 'b', 'c'], -9, 2], ['a', 'b']], [[['a', 'b', 'c'], 1, -9], []],
  ])('ARRAYSLICE(%o) is %o', (args, expected) => expect(call('ARRAYSLICE', args)).toEqual(expected));
  it('refuses a start that is not a number', () => {
    expect(() => call('ARRAYSLICE', [['a'], 'x'])).toThrow(expect.objectContaining({ code: 'ERROR' }));
    expect(() => call('ARRAYSLICE', [['a'], 1, 'x'])).toThrow(expect.objectContaining({ code: 'ERROR' }));
  });
});

it('a list of only blanks keeps them', () => {
  expect(call('ARRAYJOIN', [[null, null], '-'])).toBe('-');
  expect(call('ARRAYFLATTEN', [[null, 'a'], null])).toEqual([null, 'a']);
});
