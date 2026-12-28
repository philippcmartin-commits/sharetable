import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { holdPage } from '../../src/state/leaving.ts';

const listeners = new Set<(event: unknown) => void>();
beforeEach(() => {
  listeners.clear();
  vi.stubGlobal('addEventListener', (_: string, listener: () => void) => { listeners.add(listener); });
  vi.stubGlobal('removeEventListener', (_: string, listener: () => void) => { listeners.delete(listener); });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('asks before the page is closed for as long as one reason is left, and hurries what waits', () => {
  const hurry = vi.fn();
  const [first, second] = [holdPage(hurry), holdPage()];
  expect(listeners.size).toBe(1);
  const event = { preventDefault: vi.fn() };
  for (const listener of listeners) listener(event);
  expect([event.preventDefault.mock.calls.length, hurry.mock.calls.length]).toEqual([1, 1]);
  first(); first();
  expect(listeners.size).toBe(1);
  second();
  expect(listeners.size).toBe(0);
});
