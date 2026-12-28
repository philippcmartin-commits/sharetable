import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import styles from './Access.module.css';

/** The page around the sections: title, tabs, and a word if what is shown may be out of date. `name`: of the base or workspace. */
export function Frame<T extends string>({ name, tabs, tab, onTab, isOld, onRetry, children }: {
  name: string; tabs: readonly (readonly [T, string])[]; tab: T; onTab: (tab: T) => void; isOld: boolean; onRetry: () => void; children: ReactNode;
}) {
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1>{t('Access')}</h1>
        <p className={styles['note']}>{name}</p>
      </header>
      <nav aria-label={t('Access sections')} className={styles['tabs']}>
        {tabs.map(([one, title]) => <button key={one} type="button" aria-current={one === tab ? 'page' : undefined} onClick={() => { onTab(one); }}>{title}</button>)}
      </nav>
      {isOld && <div role="status" className={styles['old']}><p>{t('The newest state couldn\'t be loaded. What you see may be out of date.')}</p><Button onClick={onRetry}>{t('Try again')}</Button></div>}
      {children}
    </div>
  );
}
