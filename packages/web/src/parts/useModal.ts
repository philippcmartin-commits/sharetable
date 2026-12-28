import { useEffect, useRef } from 'react';
import type { KeyboardEvent, RefObject, SyntheticEvent } from 'react';
import { createStore } from '../state/store.ts';
import { giveFocusBack } from './focusBack.ts';

/** All windows that are open, the topmost last. The browser makes everything outside of that one inert. */
export const modals = createStore<readonly HTMLDialogElement[]>([]);

interface Modal {
  ref: RefObject<HTMLDialogElement | null>;
  /** Belongs on the `<dialog>`. */ events: { onCancel: (event: SyntheticEvent) => void; onClose: (event: SyntheticEvent) => void; onKeyDown: (event: KeyboardEvent) => void };
}
/**
 * Opens a `<dialog>` over everything for as long as it is on the screen, and gives the focus back at the end. Only React takes it away: `onClose` is asked,
 * and may leave it open. Browsers close a dialog by themselves when Escape is pressed a second time, whatever the page says. So Escape is caught
 * before the browser sees it, and a dialog that was closed all the same is opened again.
 */
export function useModal(onClose: () => void, begin?: (dialog: HTMLDialogElement) => void): Modal {
  const ref = useRef<HTMLDialogElement>(null);
  const latest = useRef({ onClose, begin, focused: null as HTMLElement | null });
  Object.assign(latest.current, { onClose, begin });
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const back = document.activeElement;
    dialog.showModal();
    modals.set((all) => [...all, dialog]);
    latest.current.begin?.(dialog);
    const note = (event: FocusEvent): void => { latest.current.focused = event.target as HTMLElement; };
    // Nothing has the focus, for example because the button that had it was disabled. The key press doesn't come through the dialog then.
    const pressed = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.isComposing || modals.get().at(-1) !== dialog || dialog.contains(event.target as Node) || dialog.querySelector(':popover-open')) return;
      event.preventDefault();
      latest.current.onClose();
    };
    dialog.addEventListener('focusin', note);
    document.addEventListener('keydown', pressed);
    return () => {
      dialog.removeEventListener('focusin', note);
      document.removeEventListener('keydown', pressed);
      modals.set((all) => all.filter((one) => one !== dialog));
      dialog.close();
      giveFocusBack(back);
    };
  }, []);
  return {
    ref,
    events: {
      onCancel(event) { if (event.target !== ref.current) return; event.preventDefault(); latest.current.onClose(); },
      onClose(event) {
        const dialog = ref.current;
        if (!dialog || event.target !== dialog || dialog.open || !dialog.isConnected) return;
        const { focused } = latest.current;
        dialog.showModal();
        focused?.focus({ preventScroll: true });
        latest.current.onClose();
      },
      onKeyDown(event) {
        event.stopPropagation();
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
        event.preventDefault();
        latest.current.onClose();
      },
    },
  };
}
