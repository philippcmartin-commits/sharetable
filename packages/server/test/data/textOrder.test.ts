import { expect, it } from 'vitest';
import { compareTexts, textKey } from '../../src/data/cells/textOrder.ts';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const order = (a: string, b: string): number => {
  const [first, second] = [textKey(a), textKey(b)];
  return first && second ? Math.sign(compareTexts(first, second)) : NaN;
};

it('orders texts as the collator does, with and without the faster way', () => {
  let state = 11;
  const next = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
  const printable = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index));
  // Few different characters, so that long equal beginnings and equal texts come up often.
  const alphabets = [printable, ['a', 'A', 'b', '0', '1', '9', ' '], ['0', '1', '2', '.', '-', 'x'], ['u', 'ü', 'U', 'ß', 's', '1', '01', '\t', '日', "'"], Array.from({ length: 0x1C0 }, (_, index) => String.fromCharCode(0x40 + index))];
  const text = (): string => { const from = alphabets[next(alphabets.length)] ?? printable; return Array.from({ length: 1 + next(5) }, () => from[next(from.length)]).join(''); };
  let equal = 0;
  for (let round = 0; round < 60_000; round += 1) {
    const [a, b] = [text(), text()];
    const expected = Math.sign(collator.compare(a, b));
    if (order(a, b) !== expected) expect(`${JSON.stringify([a, b])} ${order(a, b)}`).toBe(`${JSON.stringify([a, b])} ${expected}`);
    if (expected === 0) equal += 1;
  }
  expect(equal).toBeGreaterThan(100);
});
it('keeps numbers whole and long texts right', () => {
  expect(order('Item 9', 'item 10')).toBe(-1);
  expect(order('Item 010', 'item 10')).toBe(0);
  expect(order('0', '00')).toBe(0);
  expect(order(`${'a'.repeat(400)}1`, `${'A'.repeat(400)}2`)).toBe(-1);
  expect(order('9'.repeat(250), '1'.repeat(251))).toBe(-1);
  expect(textKey('')).toBeNull();
});
