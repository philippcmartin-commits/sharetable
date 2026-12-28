import { phrase } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { SaidError } from '../../../language/said.ts';
/** The formula can't be taken over. The message is for people and never has a value of a cell. */
export class Untranslatable extends SaidError {
  constructor(said: Said) { super(said); this.name = 'Untranslatable'; } // no text
}

type Token = { start: number; end: number } & (
  | { kind: 'number' | 'end' } | { kind: 'text' | 'field' | 'word' | 'sign'; value: string }
);
const LONGEST = 100_000;
const NUMBER = /(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iy;
const WORD = /[\p{L}_][\p{L}\p{N}_]*/uy;
const SPACE = /\s+/y;
const LINE_COMMENT = /\/\/[^\n]*/y;
const COMMENT = /\/\*[\s\S]*?\*\//y;

/** The text of a formula in pieces. `comments`: places of remarks, which our language doesn't have. */
export function tokenize(source: string): { tokens: Token[]; comments: { start: number; end: number }[] } {
  if (source.length > LONGEST) throw new Untranslatable(phrase('This formula is too long'));
  const [tokens, comments]: [Token[], { start: number; end: number }[]] = [[], []];
  let at = 0;
  const match = (pattern: RegExp): string | null => { pattern.lastIndex = at; return pattern.exec(source)?.[0] ?? null; };
  /** The end of a text or a name. A backslash keeps the next character from ending it. */
  const closing = (close: string): number => {
    for (let end = at + 1; end < source.length; end += 1) {
      if (source[end] === '\\') end += 1;
      else if (source[end] === close) return end + 1;
    }
    throw new Untranslatable(phrase('A quotation mark or a brace is not closed'));
  };
  while (at < source.length) {
    const start = at;
    const char = source[at] ?? '';
    const passed = match(SPACE);
    if (passed !== null) { at += passed.length; continue; }
    const comment = match(LINE_COMMENT) ?? match(COMMENT);
    if (comment !== null) { at += comment.length; comments.push({ start, end: at }); continue; }
    if (char === '"' || char === "'" || char === '{') {
      at = closing(char === '{' ? '}' : char);
      tokens.push({ kind: char === '{' ? 'field' : 'text', value: source.slice(start + 1, at - 1), start, end: at });
      continue;
    }
    const number = match(NUMBER);
    if (number !== null) { at += number.length; tokens.push({ kind: 'number', start, end: at }); continue; }
    const word = match(WORD);
    if (word !== null) { at += word.length; tokens.push({ kind: 'word', value: word, start, end: at }); continue; }
    const pair = source.slice(at, at + 2);
    const sign = ['!=', '<=', '>=', '<>'].includes(pair) ? pair : '+-*/&=<>(),'.includes(char) ? char : null;
    if (sign === null) throw new Untranslatable(phrase('The sign “{sign}” has no meaning in a formula here', { sign: String.fromCodePoint(source.codePointAt(at) ?? 0) }));
    at += sign.length;
    tokens.push({ kind: 'sign', value: sign === '<>' ? '!=' : sign, start, end: at });
  }
  tokens.push({ kind: 'end', start: at, end: at });
  return { tokens, comments };
}
