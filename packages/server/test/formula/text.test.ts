import { describe, expect, it } from 'vitest';
import type { FormulaEnv, FormulaValue } from '../../src/formula/values.ts';
import { FormulaDate, FormulaError } from '../../src/formula/values.ts';
import { textFunctions } from '../../src/formula/functions/text.ts';

const env: FormulaEnv = { nowMs: 0, timeZone: 'UTC' };

const call = (name: string, args: FormulaValue[]): FormulaValue => {
  const fn = textFunctions.find((f) => f.name === name);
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

describe('text functions', () => {
  table('CONCATENATE', [
    ['joins texts', ['a', 'b', 'c'], 'abc'],
    ['a blank joins as empty text', [null, 'a', null], 'a'],
    ['empty texts stay empty', ['', ''], ''],
    ['numbers become text', [1, 2.5], '12.5'],
    ['booleans become text', [true, false], '10'],
    ['a list becomes one argument', [['a', 'b']], 'a, b'],
    ['the limit is allowed', ['a'.repeat(50_000), 'b'.repeat(50_000)], 'a'.repeat(50_000) + 'b'.repeat(50_000)],
    ['over the limit throws', ['a'.repeat(50_001), 'b'.repeat(50_000)], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);

  table('LEFT', [
    ['the first characters', ['SugarTable', 5], 'Sugar'],
    ['more than the text gives the text', ['ab', 10], 'ab'],
    ['zero gives empty', ['ab', 0], ''],
    ['a fraction is cut down', ['abc', 2.9], 'ab'],
    ['a blank text is empty', [null, 2], ''],
    ['a blank count is zero', ['abc', null], ''],
    ['a negative count throws', ['abc', -1], new FormulaError('ERROR', 'The count cannot be negative')],
    ['one emoji is never cut in half', ['😀🙂', 1], '😀'],
    ['a huge count gives the text', ['abc', 1e9], 'abc'],
    ['an infinite count throws', ['abc', '1e999'], new FormulaError('ERROR', 'A number is needed')],
    ['a list becomes text', [['a', 'b'], 1], 'a'],
  ]);

  table('RIGHT', [
    ['the last characters', ['SugarTable', 5], 'Table'],
    ['a little more than the text gives the text', ['abcdef', 10], 'abcdef'],
    ['more than the text gives the text', ['ab', 10], 'ab'],
    ['zero gives empty', ['ab', 0], ''],
    ['a fraction is cut down', ['abc', 1.9], 'c'],
    ['a blank text is empty', [null, 2], ''],
    ['a blank count is zero', ['abc', null], ''],
    ['a negative count throws', ['abc', -1], new FormulaError('ERROR', 'The count cannot be negative')],
    ['one emoji is never cut in half', ['😀🙂', 1], '🙂'],
    ['a huge count gives the text', ['abc', 1e9], 'abc'],
  ]);

  table('MID', [
    ['the middle characters', ['SugarTable', 6, 5], 'Table'],
    ['from the start', ['SugarTable', 1, 3], 'Sug'],
    ['fractions are cut down', ['SugarTable', 5.9, 2.9], 'rT'],
    ['a start beyond the text is empty', ['ab', 5, 2], ''],
    ['a zero count is empty', ['ab', 1, 0], ''],
    ['the count may run past the end', ['abcdef', 3, 100], 'cdef'],
    ['a blank text is empty', [null, 1, 1], ''],
    ['a start below 1 throws', ['abc', 0, 1], new FormulaError('ERROR', 'The start must be 1 or more')],
    ['a negative count throws', ['abc', 1, -1], new FormulaError('ERROR', 'The count cannot be negative')],
    ['one emoji is never cut in half', ['😀🙂😉', 2, 1], '🙂'],
  ]);

  table('LEN', [
    ['counts characters', ['SugarTable'], 10],
    ['empty text is 0', [''], 0],
    ['a blank is 0', [null], 0],
    ['counts code points, not halves', ['😀🙂'], 2],
    ['a number becomes text', [123], 3],
    ['a boolean becomes text', [true], 1],
    ['a list becomes text', [['a', 'b']], 4],
    ['the limit is allowed', ['a'.repeat(100_000)], 100_000],
  ]);

  table('LOWER', [
    ['lowercases', ['HeLLo'], 'hello'],
    ['already lower stays', ['already'], 'already'],
    ['empty stays empty', [''], ''],
    ['a blank is empty', [null], ''],
    ['a number becomes text', [25], '25'],
    ['accents lowercase', ['ÄÖÜ'], 'äöü'],
    ['an emoji is untouched', ['😀A'], '😀a'],
  ]);

  table('UPPER', [
    ['uppercases', ['HeLLo'], 'HELLO'],
    ['already upper stays', ['ALREADY'], 'ALREADY'],
    ['empty stays empty', [''], ''],
    ['a blank is empty', [null], ''],
    ['accents uppercase', ['ä'], 'Ä'],
    ['one letter can become two', ['ß'], 'SS'],
    ['an emoji is untouched', ['😀a'], '😀A'],
  ]);

  table('TRIM', [
    ['spaces at both ends go', ['  hi  '], 'hi'],
    ['a leading space goes', ['  hi'], 'hi'],
    ['a trailing space goes', ['hi  '], 'hi'],
    ['tabs and newlines go', ['\thi\n'], 'hi'],
    ['only spaces gives empty', ['   '], ''],
    ['empty stays empty', [''], ''],
    ['a blank is empty', [null], ''],
    ['spaces inside stay', [' a  b '], 'a  b'],
  ]);

  table('FIND', [
    ['finds the first', ['a', 'abc'], 1],
    ['finds the middle', ['b', 'abc'], 2],
    ['finds the last', ['c', 'abc'], 3],
    ['case matters', ['B', 'abc'], 0],
    ['starts at the start position', ['a', 'banana', 3], 4],
    ['a fraction start is cut down', ['n', 'banana', 3.9], 3],
    ['not found is 0', ['z', 'abc'], 0],
    ['an empty needle is 0', ['', 'abc'], 0],
    ['a blank needle is 0', [null, 'abc'], 0],
    ['a blank text is 0', ['a', null], 0],
    ['a blank start is 1', ['a', 'abc', null], 1],
    ['a start beyond the text is 0', ['a', 'abc', 9], 0],
    ['positions count code points', ['b', 'a😀b'], 3],
    ['the start counts code points too', ['b', '😀b😀b', 3], 4],
    ['a start below 1 throws', ['a', 'abc', 0], new FormulaError('ERROR', 'The start must be 1 or more')],
  ]);

  table('SEARCH', [
    ['finds the middle', ['b', 'abc'], 2],
    ['case does not matter', ['B', 'abc'], 2],
    ['starts at the start position', ['a', 'banana', 3], 4],
    ['not found is blank', ['z', 'abc'], null],
    ['an empty needle is blank', ['', 'abc'], null],
    ['a blank needle is blank', [null, 'abc'], null],
    ['a blank text is blank', ['a', null], null],
    ['a blank start is 1', ['a', 'abc', null], 1],
    ['a start below 1 throws', ['a', 'abc', 0], new FormulaError('ERROR', 'The start must be 1 or more')],
    ['positions count code points', ['😀', 'a😀b'], 2],
    ['a number becomes text', ['2', 1234], 2],
  ]);

  table('REPLACE', [
    ['replaces the middle', ['SugarTable', 6, 5, 'Hub'], 'SugarHub'],
    ['a zero count inserts', ['abc', 2, 0, 'X'], 'aXbc'],
    ['it inserts at the start', ['abc', 1, 0, 'X'], 'Xabc'],
    ['it inserts at the end', ['abc', 4, 0, 'X'], 'abcX'],
    ['a fraction start is cut down', ['abcde', 2.9, 1, 'X'], 'aXcde'],
    ['the count may run past the end', ['abc', 2, 99, 'X'], 'aX'],
    ['a start beyond the text appends', ['abc', 9, 1, 'X'], 'abcX'],
    ['a blank text only gets the new text', [null, 1, 1, 'X'], 'X'],
    ['one emoji is never cut in half', ['😀🙂😉', 2, 1, 'X'], '😀X😉'],
    ['a negative count throws', ['abc', 1, -1, 'X'], new FormulaError('ERROR', 'The count cannot be negative')],
    ['a start below 1 throws', ['abc', 0, 1, 'X'], new FormulaError('ERROR', 'The start must be 1 or more')],
    ['over the limit throws', ['a'.repeat(99_999), 1, 0, 'bb'], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);

  table('SUBSTITUTE', [
    ['replaces all without an occurrence', ['banana', 'na', 'NA'], 'baNANA'],
    ['replaces the first occurrence', ['banana', 'na', 'NA', 1], 'baNAna'],
    ['replaces the second occurrence', ['banana', 'na', 'NA', 2], 'banaNA'],
    ['a fraction occurrence is cut down', ['banana', 'na', 'X', 1.9], 'baXna'],
    ['an empty old changes nothing', ['abc', '', 'X'], 'abc'],
    ['an empty old with an occurrence changes nothing', ['abc', '', 'X', 2], 'abc'],
    ['a blank old changes nothing', ['abc', null, 'X'], 'abc'],
    ['not found changes nothing', ['abc', 'z', 'X'], 'abc'],
    ['an occurrence beyond changes nothing', ['banana', 'na', 'X', 5], 'banana'],
    ['a blank new removes', ['abc', 'b', null], 'ac'],
    ['an occurrence below 1 throws', ['abc', 'a', 'X', 0], new FormulaError('ERROR', 'The occurrence must be 1 or more')],
    ['over the limit throws', ['a'.repeat(50_001), 'a', 'aa'], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);

  table('REPT', [
    ['repeats', ['ab', 3], 'ababab'],
    ['once is the text', ['ab', 1], 'ab'],
    ['zero is empty', ['ab', 0], ''],
    ['a fraction is cut down', ['ab', 2.9], 'abab'],
    ['a blank text stays empty', [null, 3], ''],
    ['a blank count is empty', ['ab', null], ''],
    ['a negative count throws', ['ab', -1], new FormulaError('ERROR', 'The count cannot be negative')],
    ['the limit is allowed', ['a', 100_000], 'a'.repeat(100_000)],
    ['over the limit throws', ['a', 100_001], new FormulaError('ERROR', 'A text has at most 100000 characters')],
    ['over the limit by length throws', ['a'.repeat(1000), 101], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);

  table('T', [
    ['keeps a text', ['abc'], 'abc'],
    ['keeps an empty text', [''], ''],
    ['a blank stays blank', [null], null],
    ['a number is blank', [5], null],
    ['a boolean is blank', [true], null],
    ['a list is blank', [['a']], null],
    ['a date is blank', [new FormulaDate(0, false)], null],
  ]);

  table('ENCODE_URL_COMPONENT', [
    ['encodes a space', ['a b'], 'a%20b'],
    ['encodes punctuation', ['a/b?c=d&e'], 'a%2Fb%3Fc%3Dd%26e'],
    ['empty stays empty', [''], ''],
    ['a blank is empty', [null], ''],
    ['encodes an emoji', ['😀'], '%F0%9F%98%80'],
    ['encodes an accent', ['é'], '%C3%A9'],
    ['unreserved characters stay', ["AZaz09-_.!~*'()"], "AZaz09-_.!~*'()"],
    ['a broken surrogate throws', ['\uD800'], new FormulaError('ERROR', 'This text cannot be encoded')],
    ['the limit is allowed', ['a'.repeat(50_000)], 'a'.repeat(50_000)],
    ['over the limit throws', ['😀'.repeat(8_334)], new FormulaError('ERROR', 'A text has at most 100000 characters')],
  ]);
});

it('SUBSTITUTE refuses a result of gigabytes before building it', () => {
  const startMs = performance.now();
  expect(() => call('SUBSTITUTE', ['a'.repeat(100_000), 'a', 'b'.repeat(100_000)])).toThrow(FormulaError);
  expect(performance.now() - startMs).toBeLessThan(200);
});
