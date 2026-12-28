import type { ReactNode } from 'react';
import styles from './Settings.module.css';

/** A control with its name above it, for those that carry their own `aria-label`. `plain`: around a list that opens, where a click on the name must do nothing. */
export function Setting({ label, hint, plain = false, children }: { label: string; hint?: ReactNode; plain?: boolean; children: ReactNode }) {
  const inside = <><span className={styles['label']}>{label}</span>{children}</>;
  return <div className={styles['setting']}>{plain ? <div className={styles['pair']}>{inside}</div> : <label className={styles['pair']}>{inside}</label>}{hint && <p>{hint}</p>}</div>;
}
export const Check = ({ checked, disabled = false, onChange, hint, children }: { checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; hint?: ReactNode;
  children: ReactNode }) => (
  <div className={styles['setting']}>
    <label className={styles['check']}><input type="checkbox" checked={checked} disabled={disabled} onChange={({ target }) => { onChange(target.checked); }} /><span>{children}</span></label>
    {hint && <p>{hint}</p>}
  </div>
);
