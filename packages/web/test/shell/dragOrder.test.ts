import { expect, it } from 'vitest';
import { dropBefore } from '../../src/shell/useDragOrder.ts';

it('says what comes after the place where something was dropped', () => {
  const ids = ['a', 'b', 'c', 'd'];
  expect(dropBefore(ids, 'a', 'c', false)).toBe('c');
  expect(dropBefore(ids, 'a', 'c', true)).toBe('d');
  expect(dropBefore(ids, 'a', 'd', true)).toBeNull();
  expect(dropBefore(ids, 'd', 'a', false)).toBe('a');
});
it('does nothing when it would stay where it is', () => {
  const ids = ['a', 'b', 'c'];
  expect(dropBefore(ids, 'a', 'b', false)).toBeUndefined();
  expect(dropBefore(ids, 'b', 'a', true)).toBeUndefined();
  expect(dropBefore(ids, 'c', 'b', true)).toBeUndefined();
  expect(dropBefore(ids, 'b', 'b', true)).toBeUndefined();
  expect(dropBefore(ids, 'x', 'b', true)).toBeUndefined();
});
