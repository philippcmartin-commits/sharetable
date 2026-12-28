import type { ReactNode } from 'react';
import mark from '../look/mark.svg';
import { LanguageLine } from './LanguageChoice.tsx';
import styles from './Front.module.css';

/** The page around everything one sees before signing in. */
export const Front = ({ title, children, below }: { title: string; children: ReactNode; below?: ReactNode }) => (
  <main className={styles['front']}>
    <div className={styles['card']}>
      <img src={mark} alt="" width="36" height="36" />
      <h1>{title}</h1>
      {children}
    </div>
    {below && <p className={styles['below']}>{below}</p>}
    <LanguageLine />
  </main>
);
