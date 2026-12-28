import type { BinaryOperator } from './parse.ts';
import { FormulaDate, FormulaError, instantOf, isBlank, joined, toDate, toNumber, toText } from './values.ts';
import type { FormulaEnv, FormulaValue } from './values.ts';

const one = (value: FormulaValue): FormulaValue => (Array.isArray(value) && value.length === 1 ? one(value[0] ?? null) : value);

/** For = and SWITCH. Blank equals blank and "". A list with one entry counts as that entry. A number never equals a text. */
export function equal(first: FormulaValue, second: FormulaValue, env: FormulaEnv): boolean {
  const a = one(first);
  const b = one(second);
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  if (a instanceof FormulaDate && b instanceof FormulaDate) return instantOf(a, env) === instantOf(b, env);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => equal(item, b[index] ?? null, env));
  // {Links} = "Acme, Birch" compares what is shown.
  if (Array.isArray(a) || Array.isArray(b)) return toText(a) === toText(b);
  return a === b;
}
/** null: can't be compared, so every comparison is false. That is the case for a missing date. */
function order(first: FormulaValue, second: FormulaValue, env: FormulaEnv): number | null {
  const a = one(first);
  const b = one(second);
  if (a instanceof FormulaDate || b instanceof FormulaDate) {
    const [left, right] = [toDate(a), toDate(b)];
    return left && right ? instantOf(left, env) - instantOf(right, env) : null;
  }
  const plain = (value: FormulaValue): boolean => typeof value === 'string' && value !== '' && Number.isNaN(Number(value));
  if (plain(a) && plain(b)) return a === b ? 0 : String(a) < String(b) ? -1 : 1;
  return toNumber(a) - toNumber(b);
}

export function calculate(operator: BinaryOperator, a: FormulaValue, b: FormulaValue, env: FormulaEnv): FormulaValue {
  switch (operator) {
    case '&': return joined([toText(a), toText(b)], '');
    case '=': return equal(a, b, env);
    case '!=': return !equal(a, b, env);
    case '<': case '<=': case '>': case '>=': {
      const difference = order(a, b, env);
      if (difference === null) return false;
      return operator === '<' ? difference < 0 : operator === '<=' ? difference <= 0 : operator === '>' ? difference > 0 : difference >= 0;
    }
    case '/': { const divisor = toNumber(b); if (divisor === 0) throw new FormulaError('DIV_ZERO', 'Division by zero'); return finite(toNumber(a) / divisor); }
    case '+': return finite(toNumber(a) + toNumber(b));
    case '-': return finite(toNumber(a) - toNumber(b));
    case '*': return finite(toNumber(a) * toNumber(b));
  }
}
export function finite(value: number): number {
  if (!Number.isFinite(value)) throw new FormulaError('NAN', 'The result is not a number');
  return value;
}
