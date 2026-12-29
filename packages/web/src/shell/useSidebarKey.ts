import { useEffect, useRef } from 'react';
import { modals } from '../parts/useModal.ts';

const isWrittenIn = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select')); // no text
/** Ctrl+B opens and closes the sidebar, except where it makes letters bold. */
export function useSidebarKey(turn: () => void): void {
  const now = useRef(turn);
  useEffect(() => { now.current = turn; });
  useEffect(() => {
    const pressed = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'b' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.defaultPrevented || modals.get().length > 0 || isWrittenIn(event.target)) return;
      event.preventDefault();
      now.current();
    };
    document.addEventListener('keydown', pressed);
    return () => { document.removeEventListener('keydown', pressed); };
  }, []);
}
