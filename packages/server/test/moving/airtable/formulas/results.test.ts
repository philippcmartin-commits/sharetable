import { describe, expect, it } from 'vitest';
import { compileFormula } from '../../../../src/formula/compile.ts';
import type { TypeInfo } from '../../../../src/formula/compile.ts';
import { FUNCTIONS } from '../../../../src/formula/functions/index.ts';
import { FormulaDate } from '../../../../src/formula/values.ts';
import type { FormulaValue } from '../../../../src/formula/values.ts';
import { idOf, names, translated, withIds } from './fields.ts';
import type { Name } from './fields.ts';

const TYPES: Record<Name, TypeInfo> = {
  Name: { type: 'text' }, Notes: { type: 'text' }, Price: { type: 'number' }, Count: { type: 'number' }, Done: { type: 'checkbox' }, Due: { type: 'date' }, Start: { type: 'dateTime' }, Tags: { type: 'list', items: 'text' }, Mixed: { type: 'text' },
};
const day = (text: string): FormulaDate => new FormulaDate(Date.parse(text), text.length > 10);
const FULL: Partial<Record<Name, FormulaValue>> = { Name: 'Acme 12', Notes: 'old', Price: 10, Count: 4, Done: true, Due: day('2026-12-25'), Start: day('2026-12-20T22:30:00Z'), Tags: ['b', 'a', 'b'] };
const values: FormulaValue[] = [3, null, 5];
function result(formula: string, cells: Partial<Record<Name, FormulaValue>>, isRollup = false): unknown {
  const here = translated(formula, isRollup);
  expect(here).not.toMatch(/^✗/);
  const field = (id: string): TypeInfo | undefined => { const name = names.find((one) => idOf(one) === id); return name && TYPES[name]; };
  const compiled = compileFormula(withIds(here), { field, functions: FUNCTIONS, ...(isRollup ? { values: { type: 'list', items: 'number' } as TypeInfo } : {}) });
  const row = { recordId: 'recA', createdMs: Date.parse('2026-01-02T03:04:05Z'), modifiedMs: () => 0, values, value: (id: string) => ({ Done: false, ...cells } as typeof cells)[names.find((one) => idOf(one) === id) ?? 'Name'] ?? null };
  return compiled.evaluate(row, { nowMs: Date.parse('2026-12-26T23:30:00Z'), timeZone: 'UTC' });
}
const isError = expect.objectContaining({ error: expect.any(String) });

/** Worked out by hand, as the formula means it there. */
describe('a translated formula gives', () => {
  it.each<[string, unknown]>([
    ['"No. " + {Count} * 2', 'No. 8'], ['{Price} + 1 + " €"', '11 €'], ['"a" + 1 + 2', 'a12'], ['1 + 2 + "a"', '3a'], ['{Name} + "/" + {Notes}', 'Acme 12/old'],
    ['IF({Done} = 1, "yes", "no")', 'yes'], ['IF({Done} = 0, "yes", "no")', 'no'], ['IF({Done} = {Count}, "yes", "no")', 'no'], ['IF({Price} = 0, "none", "some")', 'some'],
    ['FIND("e", {Name}, 0)', 4], ['REGEX_EXTRACT({Name}, "\\d+")', '12'], ['REGEX_REPLACE({Name}, "\\\\d", "#")', 'Acme ##'], ['{Price} / {Count} /* each */', 2.5],
    ['SWITCH({Count}, 1, 5, 4, 2, 3)', 2], ['SWITCH({Notes}, "new", 1)', null], ['ARRAYJOIN(ARRAYUNIQUE({Tags}), "; ")', 'b; a'], ['ROUND({Price} / 3, 2)', 3.33],
    ["DATETIME_FORMAT({Due}, 'dddd, MMMM Do YYYY')", 'Friday, December 25th 2026'], ["DATETIME_FORMAT(SET_TIMEZONE({Start}, 'Europe/Berlin'), 'YYYY-MM-DD HH:mm')", '2026-12-20 23:30'], ['DATETIME_DIFF({Due}, {Start}, "days")', 4], ['HOUR({Start})', 22],
    ['TODAY()', '2026-12-26'], ["DATEADD({Due}, 1, 'month')", '2027-01-25T00:00:00.000Z'], ['WORKDAY({Due}, 1)', '2026-12-28'], ['WORKDAY_DIFF({Start}, {Due})', 5], ['CREATED_TIME()', '2026-01-02T03:04:05.000Z'],
  ])('%s: %o', (formula, wanted) => { expect(result(formula, FULL)).toEqual(wanted); });

  it.each<[string, unknown]>([
    ['{Price} + 1', 1], ['{Price} * 5', 0], ['{Name} & "x"', 'x'], ['IF({Price} = 0, "none", "some")', 'none'], ['IF({Price} = BLANK(), "none", "some")', 'none'], ['IF({Price}, "some", "none")', 'none'], ['IF({Name} = BLANK(), 1, 2)', 1], ['IF({Done} = 0, "open")', 'open'], ['{Price} / {Count}', isError],
    ["DATETIME_DIFF({Due}, TODAY(), 'days')", null], ['SUM({Price}, {Count})', 0], ['LEN({Name})', 0],
  ])('%s with empty cells: %o', (formula, wanted) => { expect(result(formula, {})).toEqual(wanted); });

  it.each<[string, unknown]>([['SUM(values)', 8], ['AVERAGE(values)', 4], ['COUNTALL(values)', 3], ['COUNTA(values)', 2], ['MAX(values) - MIN(values)', 2], ['ARRAYJOIN(ARRAYCOMPACT(values), "+")', '3+5']])(
    '%s in a rollup: %o', (formula, wanted) => { expect(result(formula, {}, true)).toEqual(wanted); },
  );

  /** The list of known differences in the README. If one of them changes, the list has to change with it. */
  it.each<[string, Partial<Record<Name, FormulaValue>>, unknown]>([
    ['VALUE({Name})', { Name: '5k' }, isError], ['VALUE({Name})', { Name: '$1,200.50' }, 1200.5], ['DATETIME_PARSE({Name})', { Name: '12/25/2026' }, isError], ['DATETIME_PARSE({Name})', { Name: '2026-12-25' }, '2026-12-25T00:00:00.000Z'],
    ['AVERAGE({Price})', {}, null], ['MAX({Price})', {}, null], ['SEARCH("ACME", {Name})', FULL, 1], ['ARRAYJOIN({Tags})', FULL, 'b, a, b'], ['{Due} & ""', FULL, '2026-12-25'], ['{Done} & ""', FULL, '1'], ['{Done} & ""', {}, '0'],
    ['{Tags} & ""', { Tags: ['Miller, Tom', 'b'] }, 'Miller, Tom, b'],
  ])('%s of %o: %o, which may differ there', (formula, cells, wanted) => { expect(result(formula, cells)).toEqual(wanted); });
});
