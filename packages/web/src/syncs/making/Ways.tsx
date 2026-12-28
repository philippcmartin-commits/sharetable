import { useId } from 'react';
import styles from './Making.module.css';

/** One of a few ways, each with a line that says what it means. */
export function Ways<T extends string>({ label, value, ways, onChange }: { label: string; value: T | null; ways: readonly (readonly [T, name: string, line: string])[]; onChange: (value: T) => void }) {
  const id = useId();
  return (
    <fieldset className={styles['ways']}>
      <legend>{label}</legend>
      {ways.map(([way, name, line]) => (
        <label key={way}>
          <input type="radio" name={id} checked={value === way} aria-describedby={`${id}-${way}`} onChange={() => { onChange(way); }} />
          <span><strong>{name}</strong><small id={`${id}-${way}`}>{line}</small></span>
        </label>
      ))}
    </fieldset>
  );
}
