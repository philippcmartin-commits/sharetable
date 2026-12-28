import { useEffect, useId, useState } from 'react';
import { t } from '@sharetable/shared';
import styles from './Script.module.css';

/** A name that is taken over while somebody writes, as long as it can be one. What can't stays in the field, with the reason, and the name from before counts. */
export function NameInput({ label, value, problemWith, onName }: { label: string; value: string; problemWith: (name: string) => string | null; onName: (name: string) => void }) {
  const id = useId();
  const [written, setWritten] = useState(value);
  useEffect(() => { setWritten(value); }, [value]);
  const problem = problemWith(written);
  const take = (name: string): void => { if (name !== value && problemWith(name) === null) onName(name); };
  const isOther = written !== value;
  return (
    <div className={styles['name']}>
      <input type="text" data-name="" aria-label={label} value={written} autoComplete="off" spellCheck={false} aria-invalid={problem ? true : undefined} aria-describedby={problem || isOther ? id : undefined}
        onChange={({ target }) => { setWritten(target.value); take(target.value); }}
        // It can have become free meanwhile, because the other one with this name got another.
        onBlur={() => { take(written); }} />
      {(problem || isOther) && <p id={id} role="status" className={problem ? styles['problem'] : styles['soft']}>{[problem, isOther && value !== '' && t('Until then it is called "{name}".', { name: value })].filter(Boolean).join(' ')}</p>}
    </div>
  );
}
