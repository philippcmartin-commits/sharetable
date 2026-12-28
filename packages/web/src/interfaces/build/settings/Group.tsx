import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Icon } from '../../../parts/Icon.tsx';
import { useBuilding } from '../building.ts';
import { isProblemAt } from '../draft/places.ts';
import type { Section } from '../draft/places.ts';
import styles from './Settings.module.css';

/** Settings that belong together. They can be folded up, and `brief` says then what is set. */
export function Group({ id, title, brief, children }: { id: Section; title: string; brief?: string; children: ReactNode }) {
  const { isOpen, setOpen, wanted, arrived, state: { view }, config, item } = useBuilding();
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (wanted !== id) return;
    summary.current?.scrollIntoView({ block: 'start' });
    summary.current?.focus();
    arrived();
  }, [wanted, id, arrived]);
  const isWrong = isProblemAt(view.problems, config, { item, section: id });
  return (
    <details className={styles['group']} open={isOpen(id)} onToggle={({ currentTarget }) => { if (currentTarget.open !== isOpen(id)) setOpen(id, currentTarget.open); }}>
      <summary ref={summary}><Icon name="right" size={12} /><h3>{title}</h3>{isWrong ? <span className={styles['wrong']}><Icon name="warn" size={14} />{t('Needs you')}</span> : brief && <span
        className={styles['brief']}>{brief}</span>}</summary>
      <div className={styles['inside']}>{children}</div>
    </details>
  );
}
