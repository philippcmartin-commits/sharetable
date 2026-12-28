import { describe, expect, it } from 'vitest';
import { jsonText, pythonLiteral, shellSingle } from '../../src/apiPage/escape.ts';

describe('shellSingle', () => {
  it('escapes single quotes the POSIX way: close, escaped quote, reopen', () => {
    expect(shellSingle("O'Brien")).toBe("'O'\\''Brien'");
    expect(shellSingle("a'b'c")).toBe("'a'\\''b'\\''c'");
    expect(shellSingle('plain')).toBe("'plain'");
  });
  it('leaves backslashes, line breaks and dollars as they are', () => {
    expect(shellSingle('a \\ $ b\nc')).toBe("'a \\ $ b\nc'");
  });
});

describe('pythonLiteral', () => {
  it('escapes quotes, backslashes, line breaks and keeps dollars', () => {
    expect(pythonLiteral("O'Brien \"x\" \\ $ \nnext")).toBe('"O\'Brien \\"x\\" \\\\ $ \\nnext"');
  });
  it('writes the other values as Python writes them', () => {
    expect(pythonLiteral(null)).toBe('None');
    expect(pythonLiteral(true)).toBe('True');
    expect(pythonLiteral(-3.5)).toBe('-3.5');
    expect(pythonLiteral(['a', 1])).toBe('[\n    "a",\n    1,\n]');
    expect(pythonLiteral({ a: 'x', n: [null, false], o: {} }, 2)).toBe('{\n  "a": "x",\n  "n": [\n    None,\n    False,\n  ],\n  "o": {},\n}');
  });
  it('escapes the characters that need it inside a key too', () => {
    expect(pythonLiteral({ "O'Brien\n$": '\\' })).toBe('{\n    "O\'Brien\\n$": "\\\\",\n}');
  });
});

describe('jsonText', () => {
  it('escapes what JSON escapes, and is valid JavaScript for it', () => {
    expect(jsonText({ name: "O'Brien \"x\" \\ $ \nnext" })).toBe('{"name":"O\'Brien \\"x\\" \\\\ $ \\nnext"}');
    expect(jsonText([1, null, true])).toBe('[1,null,true]');
  });
});
