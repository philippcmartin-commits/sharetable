import { useEffect } from 'react';
import { modals } from '../parts/useModal.ts';
import { createStore } from '../state/store.ts';

export const isJumping = createStore(false);
/** Writing goes on undisturbed, except in a field that searches anyway. */
const isWriting = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type=search]), textarea, select')); // no text
/** Ctrl+K, also where the browser has a search of its own on it. */
export function useJumpKey(): void {
  useEffect(() => {
    const pressed = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.defaultPrevented || modals.get().length > 0 || isWriting(event.target)) return;
      event.preventDefault();
      isJumping.set(true);
    };
    document.addEventListener('keydown', pressed);
    return () => { document.removeEventListener('keydown', pressed); isJumping.set(false); };
  }, []);
}
