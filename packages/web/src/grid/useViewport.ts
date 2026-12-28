import { useLayoutEffect, useState } from 'react';

/** The part of the content that can be seen, in pixels. Rounded, so that scrolling a little changes nothing. */
export interface Viewport { top: number; height: number; left: number; width: number }
const STEP = 32;

/** Follows scrolling and the size of the grid, at most once per drawn frame. `element`: from a state and not from a ref, because the grid is only there after its first records. */
export function useViewport(element: HTMLElement | null): Viewport {
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 800, left: 0, width: 1200 });
  useLayoutEffect(() => {
    if (!element) return undefined;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const down = (value: number) => Math.floor(value / STEP) * STEP;
      const next = { top: down(element.scrollTop), height: down(element.clientHeight) + 2 * STEP, left: down(element.scrollLeft), width: down(element.clientWidth) + 2 * STEP };
      setViewport((before) => (before.top === next.top && before.height === next.height && before.left === next.left && before.width === next.width ? before : next));
    };
    const soon = (): void => { frame ||= requestAnimationFrame(measure); };
    measure();
    element.addEventListener('scroll', soon, { passive: true });
    const sized = new ResizeObserver(soon);
    sized.observe(element);
    return () => { element.removeEventListener('scroll', soon); sized.disconnect(); cancelAnimationFrame(frame); };
  }, [element]);
  return viewport;
}
