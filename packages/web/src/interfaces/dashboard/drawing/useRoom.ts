import { useCallback, useState } from 'react';

export interface Room { width: number; height: number }
/** The size of an element, in whole pixels. null until it is known. Its content must not change its size, or the two would never come to rest. */
export function useRoom(): [(element: HTMLElement | null) => (() => void) | undefined, Room | null] {
  const [room, setRoom] = useState<Room | null>(null);
  const measured = useCallback((element: HTMLElement | null) => {
    if (!element) return undefined;
    const sized = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const [width, height] = [Math.floor(entry.contentRect.width), Math.floor(entry.contentRect.height)];
      setRoom((old) => (old?.width === width && old.height === height ? old : { width, height }));
    });
    sized.observe(element);
    return () => { sized.disconnect(); };
  }, []);
  return [measured, room];
}
