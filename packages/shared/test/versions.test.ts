import { expect, it } from 'vitest';
import { compareVersions, isSameLine } from '../src/index.ts';

it('compares the numbers of versions, not their letters', () => {
  const sorted = ['no version', '0.2.9', '0.2.10', '0.10.0', '1.0.0'];
  expect([...sorted].reverse().sort(compareVersions)).toEqual(sorted);
  expect(compareVersions('0.3.1-ours.2', '0.3.1')).toBe(0);
  expect(compareVersions('0.3.1-ours.2', '0.3.2')).toBeLessThan(0);
});

it('knows which version only repairs another one', () => {
  expect(isSameLine('0.3.0', '0.3.7')).toBe(true);
  expect(isSameLine('0.3.0', '0.4.0')).toBe(false);
  expect(isSameLine('1.3.0', '0.3.0')).toBe(false);
  expect(isSameLine('x', 'x')).toBe(false);
});
