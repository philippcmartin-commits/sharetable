import type { ReactNode } from 'react';
import styles from './MovingIn.module.css';

/** One of a few, each with a sentence. */
export function Kinds<T extends string>({ legend, name, value, kinds, onChange }: {
  legend: string; name: string; value: T | null; kinds: readonly { kind: T; title: ReactNode; text?: ReactNode }[]; onChange: (kind: T) => void;
}) {
  return (
    <fieldset className={styles['kinds']}>
      <legend>{legend}</legend>
      {kinds.map(({ kind, title, text }) => (
        <label key={kind} className={styles['kind']}>
          <input type="radio" name={name} checked={value === kind} onChange={() => { onChange(kind); }} />
          <span><span className={styles['title']}>{title}</span>{text && <span className={styles['small']}>{text}</span>}</span>
        </label>
      ))}
    </fieldset>
  );
}
