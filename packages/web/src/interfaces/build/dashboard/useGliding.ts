import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { Held } from './useDragging.ts';
import { shifted } from './lines.ts';
import type { Point } from './lines.ts';

const GLIDE = { duration: 160, easing: 'ease-out' } as const;
/** While something is dragged, the others don't jump out of its way but glide. Not for people who want less movement. */
export function useGliding(grid: RefObject<HTMLElement | null>, held: Held | null): void {
  const before = useRef(new Map<Element, Point>());
  const [isOn, place, from] = [held !== null, held?.place, held?.from];
  useLayoutEffect(() => {
    const now = new Map<Element, Point>();
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    [...grid.current?.children ?? []].forEach((child, index) => {
      const { offsetLeft: x, offsetTop: y } = child as HTMLElement;
      now.set(child, { x, y });
      const was = before.current.get(child);
      if (!isOn || !was || isStill || index === from || (was.x === x && was.y === y)) return;
      // From where it is seen now, which can be on its way from an earlier place.
      const [left = 0, top = 0] = getComputedStyle(child).translate.split(' ').map((part) => Number.parseFloat(part) || 0);
      child.animate([{ translate: shifted({ x: was.x + left - x, y: was.y + top - y }) }, { translate: shifted({ x: 0, y: 0 }) }], GLIDE);
    });
    before.current = isOn ? now : new Map();
  }, [grid, isOn, place, from]);
}
