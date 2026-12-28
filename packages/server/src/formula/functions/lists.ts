import { FormulaDate, flatten, instantOf, isBlank, joined, toNumber, toText } from '../values.ts';
import type { FormulaEnv, FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';

/** A value that is not a list counts as a list with that one entry, blank as an empty one. Blanks inside a list stay. */
const asList = (value: FormulaValue): FormulaValue[] => (value === null || value === '' ? [] : flatten([value]));

/** One key per value. Two entries get the same key exactly when `equal` in operators.ts says they are equal. */
const keyOf = (value: FormulaValue, env: FormulaEnv): string => {
  if (isBlank(value)) return 'blank';
  return value instanceof FormulaDate ? `date ${instantOf(value, env)}` : `${typeof value} ${String(value)}`;
};

export const listFunctions: readonly FormulaFunction[] = [
  {
    name: 'ARRAYJOIN', minArgs: 1, maxArgs: 2, result: 'text',
    run: (args) => {
      const separator = args.length > 1 ? toText(args[1]!) : ', ';
      return joined(asList(args[0] ?? null).map(toText), separator);
    },
    usage: 'ARRAYJOIN(list, separator)', help: 'Joins the entries of the list into one text; blanks stay as empty texts.',
  },
  {
    name: 'ARRAYUNIQUE', minArgs: 1, maxArgs: 1, result: 'list',
    run: (args, env) => {
      const seen = new Map<string, FormulaValue>();
      for (const value of asList(args[0] ?? null)) {
        const key = keyOf(value, env);
        if (!seen.has(key)) seen.set(key, value);
      }
      return [...seen.values()];
    },
    usage: 'ARRAYUNIQUE(list)', help: 'Returns the list without repeated values, in their first order.',
  },
  {
    name: 'ARRAYCOMPACT', minArgs: 1, maxArgs: 1, result: 'list',
    run: (args) => asList(args[0] ?? null).filter((value) => !isBlank(value)),
    usage: 'ARRAYCOMPACT(list)', help: 'Returns the list without blanks and empty texts.',
  },
  {
    name: 'ARRAYFLATTEN', minArgs: 1, maxArgs: null, result: 'list',
    run: (args) => flatten(args.filter((value) => value !== null && value !== '')),
    usage: 'ARRAYFLATTEN(list, ...)', help: 'Returns all entries of all lists in one flat list.',
  },
  {
    name: 'ARRAYSLICE', minArgs: 2, maxArgs: 3, result: 'list',
    run: (args) => {
      const list = asList(args[0] ?? null);
      // Before the first entry means: from the first one on.
      const position = (value: FormulaValue): number => { const at = Math.trunc(toNumber(value)); return Math.max(0, at < 0 ? list.length + at + 1 : at); };
      const start = Math.max(1, position(args[1] ?? null));
      const end = args.length > 2 && !isBlank(args[2]!) ? position(args[2]!) : list.length;
      return list.slice(start - 1, end);
    },
    usage: 'ARRAYSLICE(list, start, end)', help: 'Returns the entries from start to end, counted from 1, negatives from the end.',
  },
];
