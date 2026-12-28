import { describe, expect, it } from 'vitest';
import { FormulaDate, FormulaError } from '../../src/formula/values.ts';
import type { FormulaEnv, FormulaValue } from '../../src/formula/values.ts';
import { logicFunctions } from '../../src/formula/functions/logic.ts';
import { equal } from '../../src/formula/operators.ts';

const env: FormulaEnv = { nowMs: 1_800_000_000_000, timeZone: 'UTC' };
const call = (name: string, args: readonly FormulaValue[]): FormulaValue => {
  const fn = logicFunctions.find((candidate) => candidate.name === name);
  if (!fn) throw new Error(`no function ${name}`);
  if (args.length < fn.minArgs) throw new Error(`${name} needs at least ${fn.minArgs} arguments`);
  if (fn.maxArgs !== null && args.length > fn.maxArgs) throw new Error(`${name} takes at most ${fn.maxArgs} arguments`);
  if (fn.runLazy) return fn.runLazy(args.map((value) => () => value), env);
  return fn.run!(args, env);
};
const day = (ms: number, hasTime = false): FormulaDate => new FormulaDate(ms, hasTime);

describe('equal', () => {
  it.each<[FormulaValue, FormulaValue, boolean]>([
    [null, '', true], [null, null, true], ['', '', true], ['a', 'a', true], ['a', 'b', false],
    [1, 1, true], [1, '1', false], [0, null, false], [true, 1, false], [true, true, true],
    [[1], 1, true], [[1], [1], true], [[1, 2], [1, 2], true], [[1, 2], [1], false], [[1, 2], [2, 1], false],
    [day(1000), day(1000), true], [day(1000), day(1000, true), false],
    [day(1000), 1000, false], [day(1000, true), day(2000, true), false],
    [['x', 1], ['x', 1], true], [['x', 1], ['x', 2], false], [[null, 1], ['', 1], true],
  ])('%o = %o is %o', (a, b, expected) => expect(equal(a, b, env)).toBe(expected));
});

describe('IF', () => {
  it.each<[FormulaValue, FormulaValue, FormulaValue, FormulaValue]>([
    [true, 1, 2, 1], [false, 1, 2, 2], [null, 1, 2, 2], ['', 1, 2, 2], [0, 1, 2, 2],
    ['x', 1, 2, 1], [[false, false], 1, 2, 2], [[false, true], 1, 2, 1], [true, [1], 2, [1]],
  ])('IF(%o, %o, %o) is %o', (condition, then, otherwise, expected) => expect(call('IF', [condition, then, otherwise])).toEqual(expected));
  it.each<[FormulaValue, FormulaValue, FormulaValue]>([
    [true, 'yes', 'yes'], [false, 'yes', null],
  ])('IF(%o, %o) is %o', (condition, then, expected) => expect(call('IF', [condition, then])).toBe(expected));
  it('evaluates only the branch it takes', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'IF')!;
    const fail = (): never => { throw new FormulaError('ERROR', 'must not run'); };
    expect(fn.runLazy!([() => true, () => 1, fail], env)).toBe(1);
    expect(fn.runLazy!([() => false, fail, () => 1], env)).toBe(1);
  });
});

describe('SWITCH', () => {
  it.each<[FormulaValue[], FormulaValue]>([
    [[2, 1, 'one', 2, 'two', 'other'], 'two'],
    [[3, 1, 'one', 2, 'two', 'other'], 'other'],
    [[3, 1, 'one', 2, 'two'], null],
    [['b', 'a', 1, 'b', 2], 2],
    [[null, '', 'blank'], 'blank'],
    [[1, [1], 'yes'], 'yes'],
    [[1, '1', 'yes', 'no'], 'no'],
    [[2, 1, 'one'], null],
    [[day(500), day(500), 'x', 'y'], 'x'],
    [[day(0), day(86_400_000), 'x', 'y'], 'y'],
  ])('SWITCH(%o) is %o', (args, expected) => expect(call('SWITCH', args)).toBe(expected));
  it('evaluates only up to the matching pattern', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'SWITCH')!;
    const fail = (): never => { throw new FormulaError('ERROR', 'must not run'); };
    expect(fn.runLazy!([() => 2, () => 1, fail, () => 2, () => 'two', fail], env)).toBe('two');
  });
});

describe('AND', () => {
  it.each<[FormulaValue[], boolean]>([
    [[true, true], true], [[true, false], false], [[[true, true], false], false],
    [[[false, false]], false], [[1, 'x'], true], [[0, true], false], [[[true, null]], false], [[[], true], false], [[null], false],
  ])('AND(%o) is %o', (args, expected) => expect(call('AND', args)).toBe(expected));
});

describe('OR', () => {
  it.each<[FormulaValue[], boolean]>([
    [[false, true], true], [[false, false], false], [[[false, true]], true],
    [[[false, false], true], true], [[null, ''], false], [[0, 'x'], true],
  ])('OR(%o) is %o', (args, expected) => expect(call('OR', args)).toBe(expected));
});

describe('XOR', () => {
  it.each<[FormulaValue[], boolean]>([
    [[true, false], true], [[true, true], false], [[true, true, true], true],
    [[false, false], false], [[[true, true, true]], true], [[1, 1], false], [[null, true], true],
  ])('XOR(%o) is %o', (args, expected) => expect(call('XOR', args)).toBe(expected));
});

describe('NOT', () => {
  it.each<[FormulaValue[], boolean]>([
    [[true], false], [[false], true], [[null], true], [[''], true],
    [[0], true], [['x'], false], [[[false, true]], false],
  ])('NOT(%o) is %o', (args, expected) => expect(call('NOT', args)).toBe(expected));
});

describe('TRUE, FALSE and BLANK', () => {
  it.each<[string, FormulaValue]>([
    ['TRUE', true], ['FALSE', false], ['BLANK', null],
  ])('%s() is %o', (name, expected) => expect(call(name, [])).toBe(expected));
});

describe('ERROR', () => {
  it.each<[FormulaValue | undefined, string]>([
    [undefined, 'This formula reports an error'], ['boom', 'boom'],
    [null, 'This formula reports an error'], ['', 'This formula reports an error'], [123, '123'],
  ])('ERROR(%o) throws %s', (message, expected) => {
    const args = message === undefined ? [] : [message];
    expect(() => call('ERROR', args)).toThrow(expect.objectContaining({ code: 'ERROR', message: expected }));
  });
  it('refuses a message longer than 100,000 characters', () => {
    expect(() => call('ERROR', ['x'.repeat(100_001)])).toThrow(expect.objectContaining({ code: 'ERROR', message: 'The message is too long' }));
  });
});

describe('ISERROR', () => {
  it.each<[FormulaValue, boolean]>([
    [5, false], [null, false], ['', false], ['x', false],
  ])('ISERROR(%o) is %o', (value, expected) => expect(call('ISERROR', [value])).toBe(expected));
  it('is true for a value that fails with a formula error', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'ISERROR')!;
    expect(fn.runLazy!([() => { throw new FormulaError('DIV_ZERO', 'x'); }], env)).toBe(true);
  });
  it('passes other exceptions through', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'ISERROR')!;
    expect(() => fn.runLazy!([() => { throw new RangeError('crash'); }], env)).toThrow(RangeError);
  });
});

describe('IFERROR', () => {
  it.each<[FormulaValue, FormulaValue, FormulaValue]>([
    [5, 0, 5], ['x', 0, 'x'], [null, 'fallback', null], [[1, 2], 0, [1, 2]],
  ])('IFERROR(%o, %o) is %o', (value, instead, expected) => expect(call('IFERROR', [value, instead])).toEqual(expected));
  it('uses instead when the value fails with a formula error', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'IFERROR')!;
    expect(fn.runLazy!([() => { throw new FormulaError('DIV_ZERO', 'x'); }, () => 42], env)).toBe(42);
  });
  it('passes other exceptions through', () => {
    const fn = logicFunctions.find((candidate) => candidate.name === 'IFERROR')!;
    expect(() => fn.runLazy!([() => { throw new RangeError('crash'); }, () => 42], env)).toThrow(RangeError);
  });
});
