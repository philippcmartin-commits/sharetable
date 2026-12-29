import { useEffect } from 'react';
import { t } from '@toastable/shared';
import { focusPage } from '../parts/focusBack.ts';
import { Icon } from '../parts/Icon.tsx';
import { modals } from '../parts/useModal.ts';
import { setPlain } from '../state/plain.ts';
import styles from './PlainBack.module.css';

const back = (): void => { setPlain(false); focusPage(); };
/** The way back from "Only this page". It is the first thing that Tab reaches, and Escape does the same as long as nothing on the page has the focus. */
export function PlainBack() {
  useEffect(() => {
    const pressed = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || modals.get().length > 0 || document.querySelector(':popover-open')) return;
      const { activeElement } = document;
      if (activeElement && activeElement !== document.body && activeElement.id !== 'main' && activeElement.id !== 'plain-back') return;
      event.preventDefault();
      back();
    };
    document.addEventListener('keydown', pressed);
    return () => { document.removeEventListener('keydown', pressed); };
  }, []);
  return <button type="button" id="plain-back" className={styles['back']} title={t('Show everything around the page again')} onClick={back}><Icon name="sidebar" /><span>{t('Show everything')}</span></button>;
}
