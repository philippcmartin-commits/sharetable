import { finite } from '../operators.ts';
import { FormulaError, single, toNumber } from '../values.ts';
import type { FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';

/** A text like "1,234.50", "$1,234.50", "50%" or "-3" as its number. Commas only where they separate thousands, so "1,5" is refused instead of read as 15. */
/** One number with words around it: "10 hrs", "Plan A: $1,200". A point of its own ("No. 5") is a word, ".5" is a number unless a letter is before it. */
const ONE_NUMBER = /^(?:[^\d+\-%.,]|[.,](?!\d))*([+-]?)[$€£¥]?(\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d+\.?\d*|(?<!\p{L})\.\d+)(%?)([^\d%:+-]*)$/u;
/** "5k" or "2 MB" could mean five or five thousand. Guessing would give a wrong sum without a word. */
const MAGNITUDE = /^\s*[kmbt]b?\s*$/i;
const valueNumber = (input: FormulaValue): number | null => {
  const value = single(input);
  if (value === null || typeof value === 'number') return value;
  const match = typeof value === 'string' ? ONE_NUMBER.exec(value.trim()) : null;
  if (!match || MAGNITUDE.test(match[4] ?? '')) throw new FormulaError('ERROR', 'A text with one clear number is needed');
  // "33.3e-2" is exact where 33.3 / 100 is not.
  return finite(Number(`${match[1]}${match[2]?.replaceAll(',', '')}${match[3] ? 'e-2' : ''}`)) + 0;
};

/** Without the noise of the division: LOG(1000) is 3, not 2.9999999999999996. */
const logarithm = (value: number, base: number): number => {
  const exact = Math.log(value) / Math.log(base);
  const whole = Math.round(exact);
  return Math.abs(exact - whole) < 1e-9 && Math.pow(base, whole) === value ? whole : exact;
};

export const numberFunctions: readonly FormulaFunction[] = [
  {
    name: 'ABS', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => Math.abs(toNumber(args[0]!)),
    usage: 'ABS(number)', help: 'Returns the number without its sign.',
  },
  {
    name: 'INT', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => Math.floor(toNumber(args[0]!)),
    usage: 'INT(number)', help: 'Rounds down to the next whole number.',
  },
  {
    name: 'SQRT', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => {
      const value = toNumber(args[0]!);
      if (value < 0) throw new FormulaError('NAN', 'The square root of a negative number is not a number');
      return finite(Math.sqrt(value));
    },
    usage: 'SQRT(number)', help: 'Returns the square root of a positive number.',
  },
  {
    name: 'EXP', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => finite(Math.exp(toNumber(args[0]!))),
    usage: 'EXP(number)', help: 'Returns e to the power of the number.',
  },
  {
    name: 'LOG', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => {
      const value = toNumber(args[0]!);
      const base = args.length > 1 ? toNumber(args[1]!) : 10;
      if (value <= 0) throw new FormulaError('NAN', 'The logarithm of zero or a negative number is not a number');
      if (base === 1) throw new FormulaError('DIV_ZERO', 'A logarithm of base one is not possible');
      if (base <= 0) throw new FormulaError('NAN', 'The base must be positive');
      return finite(logarithm(value, base));
    },
    usage: 'LOG(number, base)', help: 'Returns the logarithm of the number in the base, 10 if none is given.',
  },
  {
    name: 'POWER', minArgs: 2, maxArgs: 2, result: 'number',
    run: (args) => finite(Math.pow(toNumber(args[0]!), toNumber(args[1]!))),
    usage: 'POWER(base, power)', help: 'Returns the base to the power.',
  },
  {
    name: 'MOD', minArgs: 2, maxArgs: 2, result: 'number',
    run: (args) => {
      const a = toNumber(args[0]!);
      const b = toNumber(args[1]!);
      if (b === 0) throw new FormulaError('DIV_ZERO', 'Division by zero is not possible');
      const rest = a % b;
      return (rest !== 0 && rest < 0 !== b < 0 ? rest + b : rest) + 0;
    },
    usage: 'MOD(number, divisor)', help: 'Returns the rest of the division; it has the sign of the divisor.',
  },
  {
    name: 'VALUE', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => valueNumber(args[0]!),
    usage: 'VALUE(text)', help: 'Reads the one number in a text like "$1,234.50", "50%" or "10 hours".',
  },
];
