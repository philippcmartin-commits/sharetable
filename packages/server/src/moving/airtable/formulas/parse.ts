import { phrase } from '@sharetable/shared';
import { tokenize, Untranslatable } from './tokens.ts';

/** Where a part stands in the text, so that a translation changes only what has to change. */
interface Place { start: number; end: number }
export type Node = Place & (
  | { kind: 'number' }
  /** `value`: as it stands between the quotation marks. */ | { kind: 'text'; value: string }
  | { kind: 'field'; id: string }
  /** Without a bracket behind it, as `values` in a rollup. */ | { kind: 'word'; name: string }
  | { kind: 'call'; name: string; args: Node[] }
  | { kind: 'binary'; operator: string; sign: Place; left: Node; right: Node }
  | { kind: 'negative'; value: Node }
  | { kind: 'brackets'; inside: Node }
);

/** Weakest first. Those of one level are read from left to right. */
const LEVELS: readonly (readonly string[])[] = [['=', '!=', '<', '<=', '>', '>='], ['&'], ['+', '-'], ['*', '/']];
/** Reading and translating go down with every level, and so does our own parser, which takes 100. */
const [DEEPEST, LONGEST_CHAIN] = [100, 1000];

interface Parsed { root: Node; comments: readonly Place[] }
export function parse(source: string): Parsed {
  const { tokens, comments } = tokenize(source);
  let [position, depth] = [0, 0];
  const look = () => tokens[Math.min(position, tokens.length - 1)]!;
  const isSign = (value: string): boolean => { const token = look(); return token.kind === 'sign' && token.value === value; };
  const close = (): number => {
    if (!isSign(')')) throw new Untranslatable(phrase('A closing bracket is missing'));
    position += 1;
    return tokens[position - 1]!.end;
  };

  function level(index: number): Node {
    const operators = LEVELS[index];
    if (!operators) return unary();
    let left = level(index + 1);
    for (let count = 0; ; count += 1) {
      const token = look();
      if (token.kind !== 'sign' || !operators.includes(token.value)) return left;
      if (count >= LONGEST_CHAIN) throw new Untranslatable(phrase('This formula is too long'));
      position += 1;
      const right = level(index + 1);
      left = { kind: 'binary', operator: token.value, sign: { start: token.start, end: token.end }, left, right, start: left.start, end: right.end };
    }
  }
  function unary(): Node {
    const { start } = look();
    let isNegative = false;
    while (isSign('-') || isSign('+')) { if (isSign('-')) isNegative = !isNegative; position += 1; }
    const value = single();
    return isNegative ? { kind: 'negative', value, start, end: value.end } : { ...value, start };
  }
  function expression(): Node {
    depth += 1;
    if (depth > DEEPEST) throw new Untranslatable(phrase('This formula is nested too deeply'));
    const node = level(0);
    depth -= 1;
    return node;
  }
  function single(): Node {
    const token = look();
    const { start, end } = token;
    position += 1;
    switch (token.kind) {
      case 'number': return { kind: 'number', start, end };
      case 'text': return { kind: 'text', value: token.value, start, end };
      case 'field': return { kind: 'field', id: token.value, start, end };
      case 'word': {
        if (!isSign('(')) return { kind: 'word', name: token.value, start, end };
        position += 1;
        const args: Node[] = [];
        if (!isSign(')')) do { if (args.length > 0) position += 1; args.push(expression()); } while (isSign(','));
        return { kind: 'call', name: token.value.toUpperCase(), args, start, end: close() };
      }
      case 'sign': if (token.value === '(') { const inside = expression(); return { kind: 'brackets', inside, start, end: close() }; }
    }
    throw new Untranslatable(token.kind === 'end' ? phrase('The formula ends too early') : phrase('A value is missing in this formula'));
  }

  const root = expression();
  if (look().kind !== 'end') throw new Untranslatable(phrase('An operator or a comma is missing in this formula'));
  return { root, comments };
}
