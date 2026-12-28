import { useEffect, useRef } from 'react';

/** Calls it, as it was drawn last, when the editor is taken off the screen: by a click elsewhere, another view, or a list that has changed. */
export function useLeave(work: () => void): void {
  const latest = useRef(work);
  useEffect(() => { latest.current = work; });
  const isThere = useRef(false);
  useEffect(() => {
    isThere.current = true;
    // A moment later, because while developing React takes everything off and puts it back once.
    return () => { isThere.current = false; queueMicrotask(() => { if (!isThere.current) latest.current(); }); };
  }, []);
}
