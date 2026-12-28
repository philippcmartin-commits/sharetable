import { finite } from '../operators.ts';
import { FormulaDate, flatten, instantOf, isBlank, toNumber } from '../values.ts';
import type { FormulaEnv, FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';

/** Numbers in all arguments and lists. Texts that are numbers count, other texts, dates and blanks do not. */
const collect = (args: readonly FormulaValue[], checkboxes: boolean): number[] =>
  flatten(args).flatMap((value) => {
    if (isBlank(value)) return [];
    if (typeof value === 'number') return [value];
    if (typeof value === 'boolean') return checkboxes ? [value ? 1 : 0] : [];
    if (typeof value === 'string') { try { return [toNumber(value)]; } catch { return []; } }
    return [];
  });

/** The largest or smallest number. If all entries are dates, the latest or earliest date. */
function extreme(args: readonly FormulaValue[], env: FormulaEnv, sign: 1 | -1): FormulaValue {
  const items = flatten(args).filter((value) => !isBlank(value));
  const dates = items.filter((value) => value instanceof FormulaDate);
  if (dates.length > 0 && dates.length === items.length) return dates.reduce((best, date) => ((instantOf(date, env) - instantOf(best, env)) * sign > 0 ? date : best));
  const values = collect(items, false);
  return values.length === 0 ? null : values.reduce((best, value) => ((value - best) * sign > 0 ? value : best));
}

export const totalFunctions: readonly FormulaFunction[] = [
  {
    name: 'SUM', minArgs: 1, maxArgs: null, result: 'number',
    run: (args) => finite(collect(args, true).reduce((sum, value) => sum + value, 0)),
    usage: 'SUM(number, ...)', help: 'Adds all numbers, lists and checked boxes; other texts and blanks are skipped.',
  },
  {
    name: 'AVERAGE', minArgs: 1, maxArgs: null, result: 'number',
    run: (args) => {
      const values = collect(args, false);
      if (values.length === 0) return null;
      return finite(values.reduce((sum, value) => sum + value, 0) / values.length);
    },
    usage: 'AVERAGE(number, ...)', help: 'Returns the mean of all numbers; other texts, boxes and blanks are skipped.',
  },
  {
    name: 'COUNT', minArgs: 1, maxArgs: null, result: 'number',
    run: (args) => flatten(args).filter((value) => typeof value === 'number').length,
    usage: 'COUNT(value, ...)', help: 'Counts the numbers in the arguments and lists.',
  },
  {
    name: 'COUNTA', minArgs: 1, maxArgs: null, result: 'number',
    run: (args) => flatten(args).filter((value) => !isBlank(value)).length,
    usage: 'COUNTA(value, ...)', help: 'Counts the values that are not blank.',
  },
  {
    name: 'COUNTALL', minArgs: 1, maxArgs: null, result: 'number',
    run: (args) => flatten(args).length,
    usage: 'COUNTALL(value, ...)', help: 'Counts all values, blanks included.',
  },
  {
    name: 'MAX', minArgs: 1, maxArgs: null, result: 'items',
    run: (args, env) => extreme(args, env, 1),
    usage: 'MAX(value, ...)', help: 'Returns the largest number or the latest date.',
  },
  {
    name: 'MIN', minArgs: 1, maxArgs: null, result: 'items',
    run: (args, env) => extreme(args, env, -1),
    usage: 'MIN(value, ...)', help: 'Returns the smallest number or the earliest date.',
  },
];
