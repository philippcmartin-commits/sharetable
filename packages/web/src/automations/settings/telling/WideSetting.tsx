import type { ReactNode } from 'react';
import styles from '../Settings.module.css';

/** Like `Setting`, but as wide as the panel, for fields that people write sentences into. */
export const WideSetting = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => (
  <div className={styles['wide']}><span>{label}</span><div className={styles['line']}>{children}</div>{hint && <p>{hint}</p>}</div>
);
