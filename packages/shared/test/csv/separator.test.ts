import { describe, expect, it } from 'vitest';
import { findSeparator } from '../../src/csv/separator.ts';

describe('finding the separator', () => {
  it.each([
    ['comma', 'a,b,c\n1,2,3', ','],
    ['semicolon', 'a;b;c\n1;2;3', ';'],
    ['tab', 'a\tb\tc\n1\t2\t3', '\t'],
    ['pipe', 'a|b|c\n1|2|3', '|'],
    ['semicolon with commas in quotes', 'name;note\n"Smith, John";x\n"Doe, Jane";y', ';'],
    ['consistent semicolon beats commas', 'a;b;c\n1,2;3,4;5,6\n7;8;9', ';'],
    ['one row', 'a;b;c', ';'],
    ['no separator', 'name\nA\nB', ','],
    ['empty text', '', ','],
    ['tie goes to comma', 'a,b;c\n1,2;3', ','],
    ['pipe with semicolons inside', 'a|b|c\n1;2|3;4|5;6', '|'],
    ['tab with quoted newlines', 'name\tnote\n"a\nb"\tx\nc\ty', '\t'],
    ['comma with quoted line breaks', 'name,note\n"a\nb",x\nc,"d,e"', ','],
    ['the first line says it', 'sep=;\r\na,b,c;d\n1,2,3;4', ';'],
    ['the first line says it in quotes', '"sep=|"\na,b\n1,2', '|'],
    ['the first line says one that nobody knows', 'sep=#\na;b\n1;2', ';'],
    ['trailing separators', 'a;b;\n1;2;', ';'],
  ] as const)('%s', (_name, text, expected) => {
    expect(findSeparator(text)).toBe(expected);
  });
});
