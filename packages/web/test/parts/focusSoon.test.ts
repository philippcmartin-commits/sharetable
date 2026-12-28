import { afterEach, expect, it, vi } from 'vitest';
import { focusSoon } from '../../src/parts/focusBack.ts';

afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  ['stays where it was', 'button', 'button', true],
  ['is nowhere, because its row is gone', 'button', 'body', true],
  ['has gone somewhere else meanwhile', 'button', 'other', false],
])('a focus that %s', (_, before, now, isMoved) => {
  const page = { body: 'body', activeElement: before };
  let draw = (): void => undefined;
  vi.stubGlobal('document', page);
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => { draw = next; });
  const move = vi.fn();
  focusSoon(move);
  expect(move).not.toHaveBeenCalled();
  page.activeElement = now;
  draw();
  expect(move).toHaveBeenCalledTimes(isMoved ? 1 : 0);
});
