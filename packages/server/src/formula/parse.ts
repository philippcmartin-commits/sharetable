import { phrase } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { FormulaSyntaxError, tokenize } from './tokens.ts';
import type { Token } from './tokens.ts';

export type BinaryOperator = '+' | '-' | '*' | '/' | '&' | '=' | '!=' | '<' | '<=' | '>' | '>=';
export type FormulaNode =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  /** `name` is what the text says, an ID or a name. */ | { kind: 'field'; name: string; start: number; end: number }
  | { kind: 'call'; name: string; args: FormulaNode[]; start: number }
  | { kind: 'binary'; operator: BinaryOperator; left: FormulaNode; right: FormulaNode }
  | { kind: 'negative'; value: FormulaNode };

/** Weakest first. Operators of one level are read from left to right. */
const LEVELS: readonly (readonly string[])[] = [['=', '!=', '<', '<=', '>', '>='], ['&'], ['+', '-'], ['*', '/']];
/** Each level uses the call stack while parsing and calculating, so it needs an end. */
const MAX_DEPTH = 100;
/** A long chain a & b & c ... nests just as deep on the left. */
const MAX_CHAIN = 1000;
/** Of the whole tree. Chains inside of brackets inside of chains add up, and calculating goes down all the way. */
const MAX_HEIGHT = 1500;

export function parseFormula(source: string): FormulaNode {
  const tokens = tokenize(source);
  let position = 0;
  let depth = 0;
  const heights = new WeakMap<FormulaNode, number>();
  const above = <T extends FormulaNode>(node: T, ...inside: FormulaNode[]): T => {
    let height = 0;
    for (const one of inside) height = Math.max(height, heights.get(one) ?? 0);
    if (height >= MAX_HEIGHT) throw new FormulaSyntaxError(phrase('This formula is nested too deeply'), look().start);
    heights.set(node, height + 1);
    return node;
  };
  const look = (): Token => tokens[position] ?? { kind: 'end', start: source.length, end: source.length };
  const isSign = (value: string): boolean => { const token = look(); return token.kind === 'sign' && token.value === value; };
  const need = (value: string, message: Said): void => { if (!isSign(value)) throw new FormulaSyntaxError(message, look().start); position += 1; };

  function level(index: number): FormulaNode {
    const operators = LEVELS[index];
    if (!operators) return unary();
    let left = level(index + 1);
    for (let count = 0; ; count += 1) {
      const token = look();
      if (token.kind !== 'sign' || !operators.includes(token.value)) return left;
      if (count >= MAX_CHAIN) throw new FormulaSyntaxError(phrase('This formula is too long. Split it into several fields'), token.start);
      position += 1;
      const right = level(index + 1);
      left = above({ kind: 'binary', operator: token.value as BinaryOperator, left, right }, left, right);
    }
  }
  function unary(): FormulaNode {
    let negative = false;
    while (isSign('-') || isSign('+')) { if (isSign('-')) negative = !negative; position += 1; }
    const value = single();
    return negative ? above({ kind: 'negative', value }, value) : value;
  }
  function expression(): FormulaNode {
    depth += 1;
    if (depth > MAX_DEPTH) throw new FormulaSyntaxError(phrase('This formula is nested too deeply'), look().start);
    const node = level(0);
    depth -= 1;
    return node;
  }
  function single(): FormulaNode {
    const token = look();
    position += 1;
    if (token.kind === 'number') return { kind: 'number', value: token.value };
    if (token.kind === 'text') return { kind: 'text', value: token.value };
    if (token.kind === 'field') return { kind: 'field', name: token.value, start: token.start, end: token.end };
    if (token.kind === 'word') {
      if (!isSign('(')) return { kind: 'field', name: token.value, start: token.start, end: token.end };
      position += 1;
      const args: FormulaNode[] = [];
      if (!isSign(')')) {
        do { if (args.length > 0) position += 1; args.push(expression()); } while (isSign(','));
      }
      need(')', phrase('A closing bracket is missing'));
      return above({ kind: 'call', name: token.value.toUpperCase(), args, start: token.start }, ...args);
    }
    if (token.kind === 'sign' && token.value === '(') {
      const inside = expression();
      need(')', phrase('A closing bracket is missing'));
      return inside;
    }
    throw new FormulaSyntaxError(token.kind === 'end' ? phrase('The formula ends too early') : phrase('A value is expected here'), token.start);
  }

  const node = expression();
  if (look().kind !== 'end') throw new FormulaSyntaxError(phrase('This does not belong here. Is an operator or a comma missing?'), look().start);
  return node;
}

/** Every place where the text names a field. A word before "(" is a function. */
export function fieldPlaces(source: string): { name: string; start: number; end: number }[] {
  const tokens = tokenize(source);
  return tokens.flatMap((token, index) => {
    const next = tokens[index + 1];
    const isCall = token.kind === 'word' && next?.kind === 'sign' && next.value === '(';
    return (token.kind === 'field' || token.kind === 'word') && !isCall ? [{ name: token.value, start: token.start, end: token.end }] : [];
  });
}
