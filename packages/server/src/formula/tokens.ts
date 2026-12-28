import { ENGLISH, phrase, spoken } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
/** A mistake in the text of a formula. `at` is the position of the first wrong character, for the editor. */
export class FormulaSyntaxError extends Error {
  readonly at: number;
  /** For the person who writes the formula. */ readonly said: Said;
  constructor(said: Said, at: number) { super(spoken(said, ENGLISH)); this.said = said; this.name = 'FormulaSyntaxError'; this.at = at; }
}

export type Token = { start: number; end: number } & (
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  /** {Name} or {fldX}. `value` is the name without braces and escapes. */ | { kind: 'field'; value: string }
  /** A function name, or a field name without braces. */ | { kind: 'word'; value: string }
  | { kind: 'sign'; value: string }
  | { kind: 'end' }
);
const MAX_FORMULA_LENGTH = 20_000;
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r' };
const SPACE = /\s/;
const WORD_START = /[\p{L}_]/u;
const WORD = /[\p{L}\p{N}_]/u;

export function tokenize(source: string): Token[] {
  if (source.length > MAX_FORMULA_LENGTH) throw new FormulaSyntaxError(phrase('A formula has at most {most} characters', { most: String(MAX_FORMULA_LENGTH) }), MAX_FORMULA_LENGTH);
  const tokens: Token[] = [];
  let at = 0;
  /** Reads up to the closing character. A backslash takes the next character as it is. */
  const quoted = (close: string, isOpen: string): string => {
    const start = at;
    let value = '';
    for (at += 1; at < source.length; at += 1) {
      const char = source[at] ?? '';
      if (char === close) { at += 1; return value; }
      if (char === '\\' && at + 1 < source.length) { at += 1; const next = source[at] ?? ''; value += (close === '}' ? undefined : ESCAPES[next]) ?? next; } else value += char;
    }
    throw new FormulaSyntaxError(isOpen, start);
  };
  while (at < source.length) {
    const char = source[at] ?? '';
    const start = at;
    if (SPACE.test(char)) { at += 1; continue; }
    if (char === '"' || char === "'") { tokens.push({ kind: 'text', value: quoted(char, phrase('This text is not closed')), start, end: at }); continue; }
    if (char === '{') { tokens.push({ kind: 'field', value: quoted('}', phrase('This field name is not closed')), start, end: at }); continue; }
    if (/[0-9.]/.test(char)) {
      const text = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(source.slice(at, at + 400))?.[0];
      if (!text) throw new FormulaSyntaxError(phrase('This is not a number'), at);
      at += text.length;
      const value = Number(text);
      if (!Number.isFinite(value)) throw new FormulaSyntaxError(phrase('This number is too large'), start);
      tokens.push({ kind: 'number', value, start, end: at });
      continue;
    }
    if (WORD_START.test(char)) {
      while (at < source.length && WORD.test(source[at] ?? '')) at += 1;
      tokens.push({ kind: 'word', value: source.slice(start, at), start, end: at });
      continue;
    }
    const pair = source.slice(at, at + 2);
    const sign = ['!=', '<=', '>=', '<>'].includes(pair) ? pair : '+-*/&=<>(),'.includes(char) ? char : null;
    if (!sign) throw new FormulaSyntaxError(phrase('This character has no meaning in a formula'), at);
    at += sign.length;
    tokens.push({ kind: 'sign', value: sign === '<>' ? '!=' : sign, start, end: at });
  }
  tokens.push({ kind: 'end', start: at, end: at });
  return tokens;
}
