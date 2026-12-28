import { finite } from '../operators.ts';
import { FormulaError, toNumber } from '../values.ts';
import type { FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';

/** "1.5e-7" as plain digits with a point, so rounding can read every digit. */
const expandExponent = (text: string): string => {
  const e = text.indexOf('e');
  if (e < 0) return text;
  const mantissa = text.slice(0, e);
  const shift = Number(text.slice(e + 1));
  const point = mantissa.includes('.') ? mantissa.indexOf('.') : mantissa.length;
  const digits = mantissa.replace('.', '');
  const at = point + shift;
  if (at <= 0) return '0.' + '0'.repeat(-at) + digits;
  if (at >= digits.length) return digits + '0'.repeat(at - digits.length);
  return digits.slice(0, at) + '.' + digits.slice(at);
};

/** Adds one to the last digit of a plain digit text, carrying: "199" to "200". */
const bump = (digits: string): string => {
  const out = [...digits];
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] === '9') out[i] = '0';
    else { out[i] = String(Number(out[i]) + 1); return out.join(''); }
  }
  return '1' + out.join('');
};

/** Rounds on the decimal text of the number, away from zero: ROUND(1.005, 2) is 1.01, not 1.00. */
const roundTo = (value: number, digits: number, mode: 'half' | 'up' | 'down'): number => {
  const negative = value < 0 || Object.is(value, -0);
  const text = expandExponent(String(Math.abs(value)));
  const [whole = '', frac = ''] = text.split('.');
  let result: string;
  if (digits >= 0) {
    if (digits >= frac.length) return value === 0 ? 0 : value;
    const kept = whole + frac.slice(0, digits);
    const rest = frac.slice(digits);
    const next = Number(frac[digits] ?? '0');
    const round = mode === 'up' ? /[1-9]/.test(rest) : mode === 'half' ? next >= 5 : false;
    const fixed = round ? bump(kept) : kept;
    result = digits === 0 ? fixed : fixed.slice(0, fixed.length - digits) + '.' + fixed.slice(fixed.length - digits);
  } else {
    const cut = -digits;
    if (cut >= 309) {
      if (mode === 'up' && /[1-9]/.test(whole + frac)) throw new FormulaError('NAN', 'The result is out of range');
      return 0;
    }
    const keepLen = whole.length - cut;
    const kept = keepLen > 0 ? whole.slice(0, keepLen) : '0';
    const rest = keepLen > 0 ? whole.slice(keepLen) + frac : whole + frac;
    const next = keepLen >= 0 ? Number(whole[keepLen] ?? '0') : 0;
    const round = mode === 'up' ? /[1-9]/.test(rest) : mode === 'half' ? next >= 5 : false;
    result = (round ? bump(kept) : kept) + '0'.repeat(cut);
  }
  const out = Number(result);
  return finite(negative && out !== 0 ? -out : out);
};

/** A number of digits from an argument; halves are truncated, as in spreadsheets. */
const toDigits = (value: FormulaValue): number => Math.trunc(toNumber(value));

/** To a multiple of the step, with the division noise removed: CEILING(1.1, 0.1) is 1.1. */
const multiple = (value: number, step: number, up: boolean): number => {
  if (step === 0) throw new FormulaError('DIV_ZERO', 'A step of zero is not possible');
  if (value === 0) return 0;
  if (step < 0 && value > 0) throw new FormulaError('ERROR', 'A negative step needs a negative number');
  const quotient = Number((value / step).toPrecision(15));
  // Plus 0 turns -0 into 0.
  return finite(Number(((up ? Math.ceil(quotient) : Math.floor(quotient)) * step).toPrecision(15))) + 0;
};

/** The next even or odd whole number, away from zero. */
const evenOdd = (value: number, odd: boolean): number => {
  const away = Math.ceil(Math.abs(value));
  const next = odd ? (away % 2 === 1 ? away : away + 1) : (away % 2 === 0 ? away : away + 1);
  return finite(value < 0 ? -next : next);
};

export const roundingFunctions: readonly FormulaFunction[] = [
  {
    name: 'ROUND', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => roundTo(toNumber(args[0]!), args.length > 1 ? toDigits(args[1]!) : 0, 'half'),
    usage: 'ROUND(number, digits)', help: 'Rounds to the digits, half away from zero; negative digits round left of the point.',
  },
  {
    name: 'ROUNDUP', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => roundTo(toNumber(args[0]!), args.length > 1 ? toDigits(args[1]!) : 0, 'up'),
    usage: 'ROUNDUP(number, digits)', help: 'Rounds away from zero to the digits.',
  },
  {
    name: 'ROUNDDOWN', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => roundTo(toNumber(args[0]!), args.length > 1 ? toDigits(args[1]!) : 0, 'down'),
    usage: 'ROUNDDOWN(number, digits)', help: 'Rounds towards zero to the digits.',
  },
  {
    name: 'CEILING', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => multiple(toNumber(args[0]!), args.length > 1 ? toNumber(args[1]!) : 1, true),
    usage: 'CEILING(number, step)', help: 'Rounds up to the next multiple of the step.',
  },
  {
    name: 'FLOOR', minArgs: 1, maxArgs: 2, result: 'number',
    run: (args) => multiple(toNumber(args[0]!), args.length > 1 ? toNumber(args[1]!) : 1, false),
    usage: 'FLOOR(number, step)', help: 'Rounds down to the next multiple of the step.',
  },
  {
    name: 'EVEN', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => evenOdd(toNumber(args[0]!), false),
    usage: 'EVEN(number)', help: 'Rounds away from zero to the next even whole number.',
  },
  {
    name: 'ODD', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => evenOdd(toNumber(args[0]!), true),
    usage: 'ODD(number)', help: 'Rounds away from zero to the next odd whole number.',
  },
];
