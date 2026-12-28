import { describe, expect, it } from 'vitest';
import type { FormulaEnv, FormulaValue } from '../../src/formula/values.ts';
import { FormulaError } from '../../src/formula/values.ts';
import { patternFunctions } from '../../src/formula/functions/patterns.ts';

const env: FormulaEnv = { nowMs: 0, timeZone: 'UTC' };

const call = (name: string, args: FormulaValue[]): FormulaValue => {
  const fn = patternFunctions.find((f) => f.name === name);
  if (fn === undefined) throw new Error(`no function ${name}`);
  if (args.length < fn.minArgs || (fn.maxArgs !== null && args.length > fn.maxArgs)) throw new Error(`wrong argument count for ${name}`);
  if (fn.runLazy !== undefined) return fn.runLazy(args.map((arg) => () => arg), env);
  if (fn.run === undefined) throw new Error(`no run for ${name}`);
  return fn.run(args, env);
};

type Case = [label: string, args: FormulaValue[], expected: FormulaValue | FormulaError];

const table = (name: string, cases: Case[]): void => {
  it.each(cases)(`${name} %s`, (_label, args, expected) => {
    if (expected instanceof FormulaError) expect(() => call(name, args)).toThrow(expected);
    else expect(call(name, args)).toEqual(expected);
  });
};

describe('pattern functions', () => {
  table('REGEX_MATCH', [
    ['finds the pattern anywhere', ['abc def', 'd.f'], true],
    ['not found is false', ['abc', 'z+'], false],
    ['the anchor sees only the start', ['xxabc', '^abc'], false],
    ['case matters', ['ABC', 'abc'], false],
    ['an empty pattern matches', ['abc', ''], true],
    ['a blank pattern matches', ['abc', null], true],
    ['a blank text does not match', [null, 'a'], false],
    ['a number becomes text', [123, '2'], true],
    ['groups work', ['aaab', '(a+)(b)'], true],
    ['a wrong pattern throws', ['abc', '('], new FormulaError('ERROR', 'This pattern is not valid')],
    ['a pattern over 1000 characters throws', ['abc', 'a'.repeat(1001)], new FormulaError('ERROR', 'This pattern is not valid')],
    ['a pattern of 1000 characters is allowed', ['abc', 'a'.repeat(1000)], false],
  ]);

  table('REGEX_EXTRACT', [
    ['extracts the match', ['abc123', '\\d+'], '123'],
    ['no match is blank', ['abc', '\\d+'], null],
    ['only the first match comes out', ['a1b2', '\\d'], '1'],
    ['only the first group', ['plan 10 hrs, 20 hrs', '(\\d+) (hrs)'], '10'],
    ['a group that is only for order does not count', ['plan 10 hrs', '\\d+ (?:hrs|h)'], '10 hrs'],
    ['a group without a match is blank', ['b', '(a)?b'], null],
    ['an empty text has no match', ['', 'a'], null],
    ['an empty pattern matches empty', ['abc', ''], ''],
    ['a blank pattern matches empty', ['abc', null], ''],
    ['a blank text is blank', [null, 'a'], null],
    ['a number becomes text', [42, '\\d+'], '42'],
    ['an emoji before is fine', ['😀12', '\\d+'], '12'],
    ['a wrong pattern throws', ['abc', '(('], new FormulaError('ERROR', 'This pattern is not valid')],
    ['a pattern over 1000 characters throws', ['abc', 'a'.repeat(1001)], new FormulaError('ERROR', 'This pattern is not valid')],
  ]);

  table('REGEX_REPLACE', [
    ['replaces the match', ['abc', 'b', 'X'], 'aXc'],
    ['replaces all matches', ['a1b2', '\\d', 'X'], 'aXbX'],
    ['$1 stands for a group', ['2026-12-25', '(\\d+)-(\\d+)-(\\d+)', '$3/$2/$1'], '25/12/2026'],
    ['no match changes nothing', ['abc', 'z', 'X'], 'abc'],
    ['$$ is a literal dollar', ['ab', 'a', '$$1'], '$1b'],
    ['an empty pattern inserts', ['abc', '', 'X'], 'XaXbXcX'],
    ['a blank pattern inserts', ['abc', null, 'X'], 'XaXbXcX'],
    ['a blank text stays empty', [null, 'a', 'X'], ''],
    ['a blank replacement removes', ['abc', 'b', null], 'ac'],
    ['a number becomes text', [123, '2', 'X'], '1X3'],
    ['a wrong pattern throws', ['abc', ')', 'X'], new FormulaError('ERROR', 'This pattern is not valid')],
    ['a pattern over 1000 characters throws', ['abc', 'a'.repeat(1001), 'X'], new FormulaError('ERROR', 'This pattern is not valid')],
    ['the limit is allowed', ['a'.repeat(50_000), 'a', 'aa'], 'a'.repeat(100_000)],
    ['over the limit throws', ['a'.repeat(50_001), 'a', 'aa'], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);

  it('REGEX_MATCH finishes quickly on a pattern that blocks RegExp', () => {
    const startMs = performance.now();
    expect(call('REGEX_MATCH', ['a'.repeat(50_000) + 'b', '(a+)+$'])).toBe(false);
    expect(performance.now() - startMs).toBeLessThan(1000);
  });
});

it('REGEX_REPLACE stops at the limit and leaves unknown groups as they are', () => {
  const startMs = performance.now();
  expect(() => call('REGEX_REPLACE', ['a'.repeat(100_000), 'a', 'b'.repeat(50_000)])).toThrow(FormulaError);
  expect(performance.now() - startMs).toBeLessThan(500);
  expect(call('REGEX_REPLACE', ['ab', '(a)(x)?', '[$1$2$7$0]'])).toBe('[a$7a]b');
});

describe('the work of one cell', () => {
  const text = 'lorem ipsum 12 dolor '.repeat(700);
  const extract = patternFunctions.find((one) => one.name === 'REGEX_EXTRACT')!;
  it('is enough for ordinary patterns on long texts', () => { expect(call('REGEX_EXTRACT', [text, '[0-9]+'])).toBe('12'); });
  it('ends at the same place every time, however fast the computer is', () => {
    const work = (left: number) => () => extract.run!([text, '((x{0,30}){0,30})[yz]'], { ...env, patternWork: { left } });
    expect(work(500_000)).toThrow(/too much work/);
    expect(work(1e9)).not.toThrow();
  });
  it('counts all patterns of the formula together', () => {
    const shared = { ...env, patternWork: { left: 100_000 } };
    expect(() => { for (let round = 0; round < 50; round += 1) extract.run!([text, 'dolor'], shared); }).toThrow(/too much work/);
  });
});
