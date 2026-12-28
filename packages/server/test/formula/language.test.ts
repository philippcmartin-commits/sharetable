import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { compileFormula } from '../../src/formula/compile.ts';
import type { FormulaRow, TypeInfo } from '../../src/formula/compile.ts';
import type { FormulaFunction } from '../../src/formula/functionTypes.ts';
import { FormulaDate, FormulaError, flatten, toBoolean, toNumber } from '../../src/formula/values.ts';
import type { FormulaValue } from '../../src/formula/values.ts';
import { FormulaSyntaxError } from '../../src/formula/tokens.ts';
import { toShownFormula, toStoredFormula } from '../../src/formula/rename.ts';

// A few stand-ins, so this file tests the language and not the functions.
const define = (name: string, more: Partial<FormulaFunction>): [string, FormulaFunction] => [name, { name, minArgs: 1, maxArgs: null, result: 'number', usage: '', help: '', ...more }];
const functions = new Map([
  define('SUM', { run: (args) => flatten(args).reduce<number>((sum, value) => sum + toNumber(value), 0) }),
  define('MAX', { result: 'items', run: (args) => flatten(args).reduce((a, b) => (b instanceof FormulaDate && a instanceof FormulaDate && b.ms < a.ms ? a : b)) }),
  define('IF', { minArgs: 2, maxArgs: 3, result: 'arguments', isResult: (at) => at > 0, runLazy: ([test, yes, no]) => (toBoolean(test?.() ?? null) ? yes?.() : no?.()) ?? null }),
  define('NOW', { minArgs: 0, maxArgs: 0, result: 'dateTime', clock: 'now', run: (_, env) => new FormulaDate(env.nowMs, true) }),
  define('TODAY', { minArgs: 0, maxArgs: 0, result: 'date', clock: 'day', run: () => new FormulaDate(Date.parse('2026-12-25'), false) }),
  define('FAIL', { minArgs: 0, run: () => { throw new FormulaError('ERROR', 'broken'); } }),
]);
const env = { nowMs: Date.parse('2026-12-25T12:00:00Z'), timeZone: 'Europe/Berlin' };
const ids = { Price: newId('field'), Name: newId('field'), Due: newId('field'), Tags: newId('field'), 'Odd } name': newId('field') };
const types: Record<string, TypeInfo> = { [ids.Price]: { type: 'number' }, [ids.Name]: { type: 'text' }, [ids.Due]: { type: 'date' }, [ids.Tags]: { type: 'list', items: 'text' }, [ids['Odd } name']]: { type: 'text' } };
const day = (text: string) => new FormulaDate(Date.parse(text), text.length > 10);
const row = (values: Partial<Record<keyof typeof ids, FormulaValue>> = {}): FormulaRow => ({
  recordId: 'recX', createdMs: 0, modifiedMs: (fields) => (fields ? 1000 : 2000),
  value: (id) => Object.entries(ids).flatMap(([name, one]) => (one === id ? [values[name as keyof typeof ids] ?? null] : []))[0] ?? null,
});
const stored = (source: string) => toStoredFormula(source, (name) => (ids as Record<string, Id<'field'>>)[name] ?? null);
const compile = (source: string) => compileFormula(stored(source), { field: (id) => types[id], functions });
const run = (source: string, values = {}) => compile(source).evaluate(row(values), env);

describe('the formula language', () => {
  it.each<[string, unknown]>([
    ['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['10 - 4 - 3', 3], ['8 / 4 / 2', 1], ['-2 * -3', 6], ['--2', 2], ['1 - -1', 2], ['.5 + 1e2', 100.5], ['0.1 + 0.2 = 0.3', false],
    ['"a" & 1 + 1', 'a2'], ['"a" & "b" = "ab"', true], ['1 < 2', true], ['2 <= 1', false], ['"b" > "a"', true], ['1 != 2', true], ['1 <> 1', false], ['"1" = 1', false], ['"" = 0', false],
    [`'it\\'s' & "\\n" & "\\\\"`, "it's\n\\"], ['IF(1, "yes", FAIL())', 'yes'], ['IF(0, "yes")', null], ['if(0, 1, 2)', 2], ['SUM(1, 2, 3)', 6], ['"5" * 2', 10], ['RECORD_ID()', 'recX'],
    ['"ä" & "日本"', 'ä日本'], ['CREATED_TIME()', '1970-01-01T00:00:00.000Z'], ['TODAY()', '2026-12-25'], ['NOW()', '2026-12-25T12:00:00.000Z'],
  ])('%s gives %o', (source, result) => expect(run(source)).toEqual(result));

  it('reads fields with and without braces, blanks as 0 or ""', () => {
    expect(run('Price * 2 & {Name}', { Price: 4, Name: 'x' })).toBe('8x');
    expect(run('{Price} + 1')).toBe(1);
    expect(run('{Name} & "!"')).toBe('!');
    expect(run('{Name}')).toBe(null);
    expect(run('{Odd \\} name}', { 'Odd } name': 'ok' })).toBe('ok');
  });
  it('shows errors as a value of the cell', () => {
    expect(run('1 / 0')).toMatchObject({ error: 'DIV_ZERO' });
    expect(run('1 + FAIL()')).toEqual({ error: 'ERROR', message: 'broken' });
    expect(run('{Name} * 2', { Name: 'secret word' })).toEqual({ error: 'ERROR', message: 'A number is needed' });
    expect(run('1e308 * 10')).toMatchObject({ error: 'NAN' });
  });
  it('compares dates as moments in its zone, and a missing date never', () => {
    expect(run('{Due} < TODAY()', { Due: day('2026-12-24') })).toBe(true);
    expect(run('{Due} = TODAY()', { Due: day('2026-12-24T23:00:00Z') })).toBe(true);
    expect(run('{Due} < TODAY()')).toBe(false);
    expect(run('{Due} > "2026-12-01"', { Due: day('2026-12-24') })).toBe(true);
    expect(run('{Due} - 1', { Due: day('2026-12-24') })).toMatchObject({ error: 'ERROR' });
  });
  it.each<[string, string]>([
    ['IF(1, 1, "")', 'number'], ['IF(1, 1, "x")', 'text'], ['IF(1, TODAY(), NOW())', 'dateTime'], ['IF(1, {Due}, "")', 'date'], ['{Tags}', 'list'], ['""', 'text'], ['1 = 1', 'checkbox'], ['MAX({Due})', 'date'], ['MAX(1, 2)', 'number'],
  ])('knows that %s is a %s', (source, result) => expect(compile(source).result).toBe(result));
  it('gives every result the shape of its type', () => {
    expect(run('IF({Price}, 5, "x")', { Price: 1 })).toBe('5');
    expect(run('IF(1, {Due}, NOW())', { Due: day('2026-12-24') })).toBe('2026-12-23T23:00:00.000Z');
    expect(run('{Tags}', { Tags: ['a', '', 'b'] })).toEqual(['a', 'b']);
    expect(run('{Tags} & ""', { Tags: ['a', 'b'] })).toBe('a, b');
  });
  it('knows what it depends on', () => {
    expect(compile('{Price} & IF({Name}, NOW(), TODAY())')).toMatchObject({ fieldIds: new Set([ids.Price, ids.Name]), clock: 'now', modifiedOf: null });
    expect(compile('LAST_MODIFIED_TIME({Name})')).toMatchObject({ fieldIds: new Set(), modifiedOf: new Set([ids.Name]) });
    expect(compile('LAST_MODIFIED_TIME({Name}) & LAST_MODIFIED_TIME()').modifiedOf).toBe('any');
    expect(run('LAST_MODIFIED_TIME()')).toBe('1970-01-01T00:00:02.000Z');
  });
  it('works on "values" in a rollup and knows no fields there', () => {
    const rollup = (source: string, items: TypeInfo['type'] = 'number') => compileFormula(source, { field: () => undefined, functions, values: { type: 'list', items } });
    expect(rollup('SUM(values) * 2').evaluate({ ...row(), values: [1, 2] }, env)).toBe(6);
    expect(rollup('MAX(values)', 'date').evaluate({ ...row(), values: [day('2026-01-01'), day('2026-02-01')] }, env)).toBe('2026-02-01');
    expect(() => rollup(`{${ids.Price}}`)).toThrow(FormulaSyntaxError);
  });
  it.each<[string, number]>([
    ['', 0], ['1 +', 3], ['(1', 2], ['1 2', 2], ['SUM(1,)', 6], ['"open', 0], ['{open', 0], ['1 # 2', 2], ['NOPE(1)', 0], ['IF(1)', 0], ['NOW(1)', 0], ['1 = = 2', 4], ['LAST_MODIFIED_TIME(1)', 0], ['...', 0], ['SUM 1', 0],
  ])('%s is refused at position %i', (source, at) => {
    const place = (() => { try { compile(source); return null; } catch (error) { return error instanceof FormulaSyntaxError ? error.at : error; } })();
    expect(place).toBe(at);
  });
  it('never crashes on deep or long texts', () => {
    for (const source of ['('.repeat(5000), '-'.repeat(19_000) + '1', 'IF(1,'.repeat(3000), '1&'.repeat(9000) + '1', '{'.repeat(10_000)]) {
      const outcome = (() => { try { return typeof compile(source).evaluate(row(), env); } catch (error) { return error instanceof FormulaSyntaxError; } })();
      expect([true, 'number', 'string']).toContain(outcome);
    }
    expect(() => compile('1'.repeat(20_001))).toThrow(FormulaSyntaxError);
  });
  it('keeps the typed form when fields are renamed', () => {
    const source = 'IF( {Price}>1,  Name , "{Price}" )';
    const saved = stored(source);
    expect(saved).toBe(`IF( {${ids.Price}}>1,  {${ids.Name}} , "{Price}" )`);
    expect(toShownFormula(saved, (id) => (id === ids.Price ? 'Cost } net' : null))).toBe(`IF( {Cost \\} net}>1,  {${ids.Name}} , "{Price}" )`);
  });
});
