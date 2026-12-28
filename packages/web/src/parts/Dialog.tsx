import { useEffect, useId } from 'react';
import { holdPage } from '../state/leaving.ts';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from './Button.tsx';
import { Toasts } from './Toasts.tsx';
import { useModal } from './useModal.ts';
import styles from './Dialog.module.css';

/** The browser would choose the button that closes it, and React's autoFocus comes too early: nothing can have the focus in a closed dialog. An input for password managers only is left out. */
// no text
const focusFirst = (dialog: HTMLDialogElement): void => { dialog.querySelector<HTMLElement>(':scope > form > div :is(input, textarea, select):enabled:not([tabindex="-1"])')?.focus(); };

/** A window over everything, until `onClose` takes it away. `actions`: the buttons at the bottom. `holdsPage` false: what is typed here is no reason to ask before the page is left. */
export function Dialog({ title, onClose, children, actions, onSubmit, size = 'm', holdsPage = true }: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; onSubmit?: () => void; size?: 'm' | 'l' | 'xl'; holdsPage?: boolean;
}) {
  const { ref, events } = useModal(onClose, focusFirst);
  const id = useId();
  // The browser asks before it closes the page over something that was filled in.
  useEffect(() => {
    if (!holdsPage) return;
    let release: (() => void) | null = null;
    const typed = (): void => { release ??= holdPage(); };
    const dialog = ref.current;
    dialog?.addEventListener('input', typed);
    return () => { dialog?.removeEventListener('input', typed); release?.(); };
  }, [ref, holdsPage]);
  return (
    <dialog ref={ref} aria-labelledby={id} className={names(styles['dialog'], styles[size])} {...events}>
      <form className={styles['form']} noValidate onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}>
        <header><h2 id={id}>{title}</h2><IconButton icon="cross" label={t('Close')} onClick={onClose} /></header>
        <div className={styles['content']}>{children}</div>
        {actions && <footer>{actions}</footer>}
      </form>
      <Toasts within={ref} />
    </dialog>
  );
}
