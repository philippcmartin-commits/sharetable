import { phrase } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { SaidError } from '../../../language/said.ts';
/** A formula of Baserow that can't be read or has no counterpart here. The message is for people. */
export class Untranslatable extends SaidError {
  constructor(said: Said) { super(said); this.name = 'Untranslatable'; } // no text
}
export type Expression =
  | { kind: 'number'; text: string } | { kind: 'text'; value: string } | { kind: 'boolean'; value: boolean }
  /** field('Name') */ | { kind: 'field'; name: string } /** lookup('Link', 'Name') */ | { kind: 'lookup'; link: string; name: string }
  | { kind: 'call'; name: string; args: Expression[] };

type Token = { kind: 'number' | 'text' | 'word' | 'sign' | 'end'; text: string };
const TOKEN = /\s+|(?<number>\d+(?:\.\d+)?|\.\d+)|(?<text>'(?:[^'\\]|\\[\s\S])*'|"(?:[^"\\]|\\[\s\S])*")|(?<word>[A-Za-z_][A-Za-z0-9_]*)|(?<sign>!=|<=|>=|&&|\|\||[-+*/%=<>(),])/gy;
const LONGEST = 20_000;
/** Far more than people write, and far less than the stack of the program takes. */
const [DEEPEST, MOST_PARTS] = [100, 1000];

function tokensOf(source: string): Token[] {
  if (source.length > LONGEST) throw new Untranslatable(phrase('The formula is too long'));
  const tokens: Token[] = [];
  let end = 0;
  for (const match of source.matchAll(TOKEN)) {
    end = match.index + match[0].length;
    const kind = (['number', 'text', 'word', 'sign'] as const).find((one) => match.groups?.[one] !== undefined);
    if (kind) tokens.push({ kind, text: kind === 'text' ? match[0].slice(1, -1).replace(/\\([\s\S])/g, '$1') : match[0] });
  }
  if (end !== source.length) throw new Untranslatable(phrase('Something in this formula has no meaning here'));
  return [...tokens, { kind: 'end', text: '' }];
}

/** Operators by how tightly they bind, the loosest first. Each is a call of the function that does the same. */
const LEVELS: readonly Readonly<Record<string, string>>[] = [
  { '||': 'or' }, { '&&': 'and' }, { '=': 'equal', '!=': 'not_equal' }, { '>': 'greater_than', '>=': 'greater_than_or_equal', '<': 'less_than', '<=': 'less_than_or_equal' },
  { '+': 'add', '-': 'minus' }, { '*': 'multiply', '/': 'divide', '%': 'mod' },
];

export function parse(source: string): Expression {
  const tokens = tokensOf(source);
  let [at, depth, parts] = [0, 0, 0];
  const next = (): Token => tokens[at]!;
  const isSign = (sign: string): boolean => next().kind === 'sign' && next().text === sign;
  const expect = (sign: string): void => { if (!isSign(sign)) throw new Untranslatable(phrase('This formula is not complete')); at += 1; };

  function level(index: number): Expression {
    const names = LEVELS[index];
    if (!names) return single();
    let left = level(index + 1);
    while (next().kind === 'sign' && Object.hasOwn(names, next().text)) {
      const name = names[next().text]!;
      at += 1;
      left = { kind: 'call', name, args: [left, level(index + 1)] };
    }
    return left;
  }
  function single(): Expression {
    if ((depth += 1) > DEEPEST || (parts += 1) > MOST_PARTS) throw new Untranslatable(phrase('The formula is too long or nested too deep'));
    try { return one(); } finally { depth -= 1; }
  }
  function one(): Expression {
    const { kind, text } = next();
    at += 1;
    if (kind === 'number') return { kind, text };
    if (kind === 'text') return { kind, value: text };
    if (kind === 'word') return isSign('(') ? call(text.toLowerCase()) : constant(text.toLowerCase());
    if (kind === 'sign' && text === '-') return { kind: 'call', name: 'minus', args: [{ kind: 'number', text: '0' }, single()] };
    if (kind === 'sign' && text === '(') { const inside = level(0); expect(')'); return inside; }
    throw new Untranslatable(phrase('This formula is not complete'));
  }
  function call(name: string): Expression {
    expect('(');
    const args: Expression[] = [];
    while (!isSign(')')) { if (args.length > 0) expect(','); args.push(level(0)); }
    expect(')');
    const [first, second] = args;
    if (name === 'field' && args.length === 1 && first?.kind === 'text') return { kind: 'field', name: first.value };
    if (name === 'lookup' && args.length === 2 && first?.kind === 'text' && second?.kind === 'text') return { kind: 'lookup', link: first.value, name: second.value };
    return { kind: 'call', name, args };
  }
  const constant = (word: string): Expression => {
    if (word !== 'true' && word !== 'false') throw new Untranslatable(phrase('Something in this formula has no meaning here'));
    return { kind: 'boolean', value: word === 'true' };
  };
  const result = level(0);
  if (next().kind !== 'end') throw new Untranslatable(phrase('This formula is not complete'));
  return result;
}
