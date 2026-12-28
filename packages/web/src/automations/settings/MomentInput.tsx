import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import { clockOf, momentOf } from '../../fields/moments.ts';
import styles from './Settings.module.css';

/** A day and a time in one zone. It only passes on what is a whole moment. */
export function MomentInput({ label, value, timeZone, onChange }: { label: string; value: string | null; timeZone: string; onChange: (moment: string | null) => void }) {
  const known = value === null ? null : clockOf(value, timeZone);
  const [written, setWritten] = useState({ day: known?.day ?? '', time: known?.time ?? '09:00' });
  // Another moment from outside, for example after an undo. Compared as text, so a new object doesn't count.
  useEffect(() => { setWritten((now) => ({ day: known?.day ?? '', time: known?.time ?? now.time })); }, [known?.day, known?.time]);
  const put = (next: { day: string; time: string }): void => {
    setWritten(next);
    const moment = next.day && next.time ? momentOf(next.day, next.time, timeZone) : null;
    if (moment || !next.day) onChange(moment);
  };
  // Half a moment isn't saved. Whoever goes on to something else sees again what is.
  const leave = (): void => { setWritten((now) => ({ day: known?.day ?? '', time: known?.time ?? (now.time || '09:00') })); };
  return (
    <div role="group" aria-label={label} className={styles['line']} onBlur={({ currentTarget, relatedTarget }) => { if (!currentTarget.contains(relatedTarget)) leave(); }}>
      <input type="date" aria-label={t('{label}: day', { label })} className={styles['input']} value={written.day} onChange={({ target }) => { put({ ...written, day: target.value }); }} />
      <input type="time" aria-label={t('{label}: time', { label })} className={styles['input']} value={written.time} onChange={({ target }) => { put({ ...written, time: target.value }); }} />
    </div>
  );
}
