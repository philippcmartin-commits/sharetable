import { expect, it } from 'vitest';
import { marked } from '../../src/fields/editors/marking.ts';
import type { Mark } from '../../src/fields/editors/marking.ts';

/** "|" stands where the choice begins and ends. */
const run = (drawn: string, mark: Mark): string => {
  const [from, to] = [drawn.indexOf('|'), drawn.lastIndexOf('|') - 1];
  const next = marked({ text: drawn.replaceAll('|', ''), from, to }, mark);
  return `${next.text.slice(0, next.from)}|${next.text.slice(next.from, next.to)}|${next.text.slice(next.to)}`;
};
it.each<[string, Mark, string]>([
  ['a |b| c', 'bold', 'a **|b|** c'], ['a **|b|** c', 'bold', 'a |b| c'], ['a || c', 'italic', 'a *||* c'],
  ['see |here|', 'link', 'see [|here|](https://)'], ['one\ntw|o|', 'heading', 'one\n# tw|o|'], ['one\n# tw|o|', 'heading', 'one\ntw|o|'],
  ['|a\nb|', 'list', '- |a\n- b|'], ['- |a\n- b|', 'list', '|a\nb|'], ['a\n|b|', 'ticks', 'a\n- [ ] |b|'],
])('%s with %s', (before, mark, after) => { expect(run(before, mark)).toBe(after); });
