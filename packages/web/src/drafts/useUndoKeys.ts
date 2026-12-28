import { useEffect } from 'react';
import { modals } from '../parts/useModal.ts';

/** Ctrl+Z and Ctrl+Y for the whole page: what had the focus can be gone, for example with something that was deleted. */
export function useUndoKeys(open: { undo: () => unknown; redo: () => unknown }): void {
  useEffect(() => {
    const onUndo = (event: KeyboardEvent): void => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented || (key !== 'z' && key !== 'y')) return;
      // A plain text field undoes its own letters first, as everywhere. The fields with values can't, so they take part here.
      if ((event.target as Element).closest('input:not([type=checkbox]), textarea') || (modals.get().length > 0 && !(event.target as Element).closest('[contenteditable]'))) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) open.redo(); else open.undo();
    };
    document.addEventListener('keydown', onUndo);
    return () => { document.removeEventListener('keydown', onUndo); };
  }, [open]);
}
