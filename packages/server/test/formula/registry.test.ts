import { expect, it } from 'vitest';
import { compileFormula } from '../../src/formula/compile.ts';
import type { FormulaRow } from '../../src/formula/compile.ts';
import { FUNCTIONS } from '../../src/formula/functions/index.ts';
import { dateFunctions } from '../../src/formula/functions/dates.ts';

const row: FormulaRow = { recordId: 'rec1', createdMs: 0, value: () => null, modifiedMs: () => null };
const calculate = (text: string) => compileFormula(text, { functions: FUNCTIONS, field: () => undefined }).evaluate(row, { nowMs: Date.parse('2026-12-25T12:00:00Z'), timeZone: 'Europe/Berlin' });

it('has every function once, with a usage that starts with its name and one sentence of help', () => {
  for (const [name, one] of FUNCTIONS) {
    expect(one.name).toBe(name);
    expect(one.usage.startsWith(`${name}(`)).toBe(true);
    expect(one.help).toMatch(/\.$/);
    expect(one.run === undefined).toBe(one.runLazy !== undefined);
  }
  expect(dateFunctions.every((one) => FUNCTIONS.get(one.name) === one)).toBe(true);
  expect(FUNCTIONS.size).toBeGreaterThan(70);
});
it.each([
  ['IF(IS_BEFORE("2026-12-24", TODAY()), "late", "fine")', 'late'],
  ['DATETIME_FORMAT(DATEADD(TODAY(), 1, "week"), "D. MMM")', '1. Jan'],
  ['WORKDAY("2026-12-24", 1)', '2026-12-25'],
  ['DATEADD("2026-12-31", 1, "day")', '2026-12-31T23:00:00.000Z'],
  ['ROUND(SUM(1, 2, 3) / 7, 2) & " " & UPPER(LEFT("table", 3))', '0.86 TAB'],
  ['SWITCH(WEEKDAY(NOW()), 5, "Friday", "another day")', 'Friday'],
  ['IFERROR(1 / 0, "none")', 'none'],
])('works together with the compiler: %s', (text, expected) => expect(calculate(text)).toEqual(expected));
it.each([
  ['SWITCH("b", "a", 1, "b", 2)', 'number'], ['SWITCH("b", "a", 1, "b", 2, 3)', 'number'], ['SWITCH("b", "a", 1, "b", 2, "none")', 'text'],
  ['SWITCH(1, 1, "one", 2, "two")', 'text'], ['SWITCH(1, 1, TODAY(), 2, NOW())', 'dateTime'],
])('%s is a %s, whatever its patterns are', (text, result) => expect(compileFormula(text, { functions: FUNCTIONS, field: () => undefined }).result).toBe(result));
