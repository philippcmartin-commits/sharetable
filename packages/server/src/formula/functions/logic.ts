import { equal } from '../operators.ts';
import { FormulaError, flatten, isBlank, toBoolean, toText } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';

export const logicFunctions: readonly FormulaFunction[] = [
  {
    name: 'IF', minArgs: 2, maxArgs: 3, result: 'arguments', isResult: (at) => at > 0,
    runLazy: (args) => (toBoolean(args[0]!()) ? args[1]!() : args.length > 2 ? args[2]!() : null),
    usage: 'IF(condition, then, else)', help: 'Returns then if the condition is true, else otherwise.',
  },
  {
    name: 'SWITCH', minArgs: 3, maxArgs: null, result: 'arguments',
    // Value, then pattern and result by turns, and a default if one is left over. The patterns say nothing about the result.
    isResult: (at, count) => at > 0 && (at % 2 === 0 || at === count - 1),
    runLazy: (args, env) => {
      const value = args[0]!();
      const pairs = (args.length - 1) >> 1;
      for (let i = 0; i < pairs; i++) if (equal(value, args[1 + 2 * i]!(), env)) return args[2 + 2 * i]!();
      return args.length > 1 + 2 * pairs ? args[1 + 2 * pairs]!() : null;
    },
    usage: 'SWITCH(value, pattern, result, ..., default)', help: 'Returns the result of the first pattern that equals the value, or the default.',
  },
  {
    name: 'AND', minArgs: 1, maxArgs: null, result: 'checkbox',
    // An empty list is a blank, so not true.
    run: (args) => args.every((value) => (Array.isArray(value) ? value.length > 0 && flatten(value).every(toBoolean) : toBoolean(value))),
    usage: 'AND(condition, ...)', help: 'True if every condition is true.',
  },
  {
    name: 'OR', minArgs: 1, maxArgs: null, result: 'checkbox',
    run: (args) => flatten(args).some(toBoolean),
    usage: 'OR(condition, ...)', help: 'True if at least one condition is true.',
  },
  {
    name: 'XOR', minArgs: 1, maxArgs: null, result: 'checkbox',
    run: (args) => flatten(args).reduce((count: number, value) => count + (toBoolean(value) ? 1 : 0), 0) % 2 === 1,
    usage: 'XOR(condition, ...)', help: 'True if an odd number of conditions is true.',
  },
  {
    name: 'NOT', minArgs: 1, maxArgs: 1, result: 'checkbox',
    run: (args) => !toBoolean(args[0]!),
    usage: 'NOT(condition)', help: 'True if the condition is false.',
  },
  {
    name: 'TRUE', minArgs: 0, maxArgs: 0, result: 'checkbox',
    run: () => true,
    usage: 'TRUE()', help: 'The checkbox true.',
  },
  {
    name: 'FALSE', minArgs: 0, maxArgs: 0, result: 'checkbox',
    run: () => false,
    usage: 'FALSE()', help: 'The checkbox false.',
  },
  {
    name: 'BLANK', minArgs: 0, maxArgs: 0, result: 'blank',
    run: () => null,
    usage: 'BLANK()', help: 'Returns a blank.',
  },
  {
    name: 'ERROR', minArgs: 0, maxArgs: 1, result: 'blank',
    run: (args) => {
      const message = args.length === 0 || isBlank(args[0] ?? null) ? 'This formula reports an error' : toText(args[0]!);
      throw new FormulaError('ERROR', message.length > 100_000 ? 'The message is too long' : message);
    },
    usage: 'ERROR(message)', help: 'Shows an error with the message.',
  },
  {
    name: 'ISERROR', minArgs: 1, maxArgs: 1, result: 'checkbox',
    runLazy: (args) => { try { args[0]!(); return false; } catch (error) { if (error instanceof FormulaError) return true; throw error; } },
    usage: 'ISERROR(value)', help: 'True if the value fails with a formula error.',
  },
  {
    name: 'IFERROR', minArgs: 2, maxArgs: 2, result: 'arguments',
    runLazy: (args) => { try { return args[0]!(); } catch (error) { if (error instanceof FormulaError) return args[1]!(); throw error; } },
    usage: 'IFERROR(value, instead)', help: 'Returns the value, or instead if the value fails.',
  },
];
