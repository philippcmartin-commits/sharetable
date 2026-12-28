import { describe, expect, it } from 'vitest';
import { blocksOf, inlineOf, ticked } from '../src/model/marks.ts';

describe('inlineOf', () => {
  it.each([
    ['plain', ['plain']],
    ['a **b** c', ['a ', { as: 'bold', inside: ['b'] }, ' c']],
    ['**a *b* c**', [{ as: 'bold', inside: ['a ', { as: 'italic', inside: ['b'] }, ' c'] }]],
    ['~~x~~ and `**y**`', [{ as: 'struck', inside: ['x'] }, ' and ', { as: 'code', text: '**y**' }]],
    // Signs that are no marks.
    ['2 * 3 * 4', ['2 * 3 * 4']], ['snake_case_name', ['snake_case_name']], ['** a**', ['** a**']], ['a ** b', ['a ** b']], ['*open', ['*open']],
    ['[Docs](https://example.com/a)', [{ as: 'link', address: 'https://example.com/a', text: 'Docs' }]],
    ['see https://example.com/a_b_c. Then', ['see ', { as: 'link', address: 'https://example.com/a_b_c', text: 'https://example.com/a_b_c' }, '. Then']],
    ['Hi @[usrAAAAAAAAAAAAAA]!', ['Hi ', { as: 'person', id: 'usrAAAAAAAAAAAAAA' }, '!']], ['a@[usr1]', ['a@[usr1]']],
  ])('%s', (text, parts) => { expect(inlineOf(text)).toEqual(parts); });
  it.each(['[x](javascript:alert(1))', '[x](data:text/html,1)', '[x](JaVaScRiPt:1)', '[x](//example.com)', '<img src=x onerror=1>'])('makes no link of %s', (text) => {
    expect(inlineOf(text).every((part) => typeof part === 'string')).toBe(true);
  });
  it('stays fast with a text full of marks', () => {
    const began = performance.now();
    for (const text of ['*'.repeat(50_000), '**a '.repeat(20_000), '*a '.repeat(30_000), '_a'.repeat(30_000), '['.repeat(50_000), '`a``'.repeat(20_000), '@['.repeat(30_000), '**a *b ~~c '.repeat(8000), '**a** '.repeat(20_000)]) inlineOf(text);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});
describe('blocksOf', () => {
  it('finds headings, lists, ticks, quotes and code', () => {
    const text = '# Title\nOne\ntwo\n\n- a\n- [x] b\n1. c\n> q\n> r\n```\n**raw**\n```\n#none';
    expect(blocksOf(text)).toEqual([
      { as: 'heading', level: 1, inside: ['Title'] }, { as: 'text', inside: ['One\ntwo'] },
      { as: 'list', ordered: false, items: [{ inside: ['a'], done: null, line: 4 }, { inside: ['b'], done: true, line: 5 }] }, { as: 'list', ordered: true, items: [{ inside: ['c'], done: null, line: 6 }] },
      { as: 'quote', inside: ['q', '\n', 'r'] }, { as: 'code', text: '**raw**' }, { as: 'text', inside: ['#none'] },
    ]);
  });
  it('keeps a code mark that never closes as text', () => { expect(blocksOf('```\na')).toEqual([{ as: 'text', inside: ['```\na'] }]); });
  it('sets the tick of one line only', () => { expect(ticked('- [ ] a\n- [ ] b [ ]', 1, true)).toBe('- [ ] a\n- [x] b [ ]'); expect(ticked('- [X] a', 0, false)).toBe('- [ ] a'); });
});
