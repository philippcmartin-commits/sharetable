import { describe, expect, it } from 'vitest';
import { compileFormula } from '../../src/formula/compile.ts';
import { FUNCTIONS } from '../../src/formula/functions/index.ts';
import { FormulaSyntaxError } from '../../src/formula/tokens.ts';
import { toNumber } from '../../src/formula/values.ts';
import type { FormulaValue } from '../../src/formula/values.ts';

const env = { nowMs: 1_800_000_000_000, timeZone: 'UTC' };
/** Calculates with "values", as a rollup does. */
const run = (formula: string, values: FormulaValue[] = []) =>
  compileFormula(formula, { functions: FUNCTIONS, field: () => undefined, values: { type: 'list', items: 'text' } }).evaluate({ recordId: 'rec', createdMs: 0, value: () => null, modifiedMs: () => null, values }, env);
const list = (length: number, item: FormulaValue = 1): FormulaValue[] => Array.from({ length }, () => item);
const tooMany = { error: 'ERROR', message: 'A list has at most 10000 entries' };
const tooLong = { error: 'ERROR', message: 'A text has at most 100000 characters' };

describe('lists', () => {
  it('have at most 10,000 entries', () => {
    expect(run('ARRAYFLATTEN(values)', list(10_000))).toHaveLength(10_000);
    expect(run('ARRAYFLATTEN(values, 1)', list(10_000))).toEqual(tooMany);
    expect(run('ARRAYFLATTEN(values, values, values)', list(4000))).toEqual(tooMany);
    expect(run('values', list(10_001))).toEqual(tooMany);
    expect(run('ARRAYCOMPACT(values)', [list(6000), list(6000)])).toEqual(tooMany);
    expect(run('SUM(values)', list(10_001))).toEqual(tooMany);
  });
  it('have at most a million characters', () => {
    expect(run('values', list(10, 'x'.repeat(100_000)))).toHaveLength(10);
    expect(run('values', list(11, 'x'.repeat(100_000)))).toMatchObject({ error: 'ERROR', message: expect.stringContaining('1000000 characters') });
  });
});

describe('texts', () => {
  it.each(['values & ""', 'CONCATENATE(values)', 'ARRAYJOIN(values)', 'LEN(values)', 'IF(1, values & "", "x")'])('%s refuses a text over 100,000 characters', (formula) => {
    expect(run(formula, list(2, 'x'.repeat(60_000)))).toEqual(tooLong);
  });
  it('is not built before its length is known', () => {
    const [text, started] = ['x'.repeat(50_000), performance.now()];
    expect(run('REGEX_REPLACE(ARRAYJOIN(ARRAYSLICE(values, 1, 1)), ".*", ARRAYJOIN(ARRAYSLICE(values, 2)))', [text, '$0'.repeat(20_000)])).toEqual(tooLong);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it('keeps what a replacement could always do', () => expect(run('REGEX_REPLACE("a1b2", "([a-z])(\\\\d)", "$2$1$$$9")')).toBe('1a$$92b$$9'));
  it('is quickly known not to be a number', () => {
    const started = performance.now();
    expect(() => toNumber(`${'1'.repeat(99_000)}x`)).toThrow('A number is needed');
    expect(performance.now() - started).toBeLessThan(200);
    expect([toNumber(' 5. '), toNumber('.5'), toNumber('-1.25e2')]).toEqual([5, 0.5, -125]);
  });
});

describe('nesting', () => {
  const nested = (chain: number, brackets: number): string => { let text = '1'; for (let i = 0; i < brackets; i += 1) text = `(${text}${'+1'.repeat(chain)})`; return text; };
  it('refuses chains inside of chains with a clear message', () => {
    for (const [chain, brackets] of [[950, 10], [600, 3], [95, 95]] as const) {
      expect(() => run(nested(chain, brackets))).toThrow(FormulaSyntaxError);
      expect(() => run(nested(chain, brackets))).toThrow('nested too deeply');
    }
  });
  it('calculates everything it accepts', () => {
    expect(run(nested(700, 2))).toBe(1401);
    expect(run(`IF(1, ${nested(13, 90)}, 0)`)).toBe(1171);
  });
});
