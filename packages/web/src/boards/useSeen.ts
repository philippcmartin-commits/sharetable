import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useViewport } from '../grid/useViewport.ts';
import type { Viewport } from '../grid/useViewport.ts';

/** The visible part of an element that a board also needs as a ref. */
export function useSeen(scroller: RefObject<HTMLElement | null>): Viewport {
  const [element, setElement] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setElement(scroller.current); });
  return useViewport(element);
}
