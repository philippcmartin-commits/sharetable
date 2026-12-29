import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import type { FilterGroup } from '@toastable/shared';
import { IconButton } from '../parts/Button.tsx';
import styles from './ShowIf.module.css';

interface Props { name: string; showIf: FilterGroup | undefined; children: ReactNode }
/** "Show only if" for one field. `children`: the editor of the conditions. */
export function ShowIf({ name, showIf, children }: Props) {
  return (
    <section className={styles['showIf']} aria-label={t('Show {name} only if', { name })}>
      <strong>{t('Show {name} only if', { name })}</strong>
      {showIf?.items.length === 0 ? <p>{t('It depends on a field that you can\'t see.')}</p> : children}
      <p>{t('This is about looks in the window of a record and protects nothing: whoever may read the field still finds its value elsewhere.')}</p>
    </section>
  );
}
export const ShowIfButton = ({ name, showIf, isOpen, onToggle }: Omit<Props, 'children'> & { isOpen: boolean; onToggle: () => void }) => (
  <span className={showIf ? styles['on'] : undefined}>
    <IconButton icon="filter" label={showIf ? t('{name} is only shown under conditions', { name }) : t('Show {name} only under conditions', { name })} aria-expanded={isOpen} onClick={onToggle} />
  </span>
);
/** The setting with other conditions. null: always shown, and then nothing about it is kept. */
export function withShowIf<F extends { showIf?: FilterGroup | undefined }>({ showIf: _before, ...field }: F, showIf: FilterGroup | null): Omit<F, 'showIf'> & { showIf?: FilterGroup } {
  return showIf ? { ...field, showIf } : field;
}
