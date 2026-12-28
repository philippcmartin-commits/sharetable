import { describe, expect, it } from 'vitest';
import { spotFor } from '../../src/parts/Popover.tsx';

const room = { width: 1000, height: 600 };
const at = (left: number, top: number, width = 100, height = 30) => ({ left, top, right: left + width, bottom: top + height });
describe('where a panel opens', () => {
  it('opens below, from the left edge', () => { expect(spotFor(at(100, 50), { width: 200, height: 300 }, room)).toEqual({ left: 100, top: 84 }); });
  it('opens at the right edge when asked', () => { expect(spotFor(at(500, 50), { width: 200, height: 300 }, room, true)).toEqual({ left: 400, top: 84 }); });
  it('opens above when there is more room', () => { expect(spotFor(at(100, 500), { width: 200, height: 300 }, room)).toEqual({ left: 100, top: 196 }); });
  it('stays inside of the window', () => {
    expect(spotFor(at(950, 50), { width: 200, height: 300 }, room).left).toBe(796);
    expect(spotFor(at(-50, 50), { width: 200, height: 300 }, room).left).toBe(4);
    expect(spotFor(at(100, 250), { width: 200, height: 590 }, room).top).toBe(6);
  });
});
