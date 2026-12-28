import { useId } from 'react';
import { t, tCount } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import type { ImportProgress as Progress } from './sendBatches.ts';
import styles from './ImportProgress.module.css';

/** Progress bar with a label, a Stop button, and a pause message with retry and stop. */
export function ImportProgress({ progress, pause, stopping, onRetry, onStop }: {
  progress: Progress;
  pause: { message: string } | null;
  stopping: boolean;
  onRetry: () => void;
  onStop: () => void;
}) {
  const id = useId();
  const shown = Math.min(progress.done, progress.total);
  const max = Math.max(1, progress.total);
  return (
    <section className={styles['progress']} aria-label={t('Import progress')}>
      <label htmlFor={`${id}-bar`}>
        {tCount(progress.created, '{count} record imported.', '{count} records imported.')}
        {' '}{tCount(progress.total, '{done} of {count} rows done.', '{done} of {count} rows done.', { done: shown })}
      </label>
      <progress id={`${id}-bar`} max={max} value={shown} />
      {pause ? (
        <div role="alert" className={styles['paused']}>
          <p className={styles['message']}>{pause.message}</p>
          <p>{t('The import is paused. Check the connection or your access, then try again. Records that are already imported stay in the table.')}</p>
          <div className={styles['buttons']}>
            <Button look="main" onClick={onRetry}>{t('Try again')}</Button>
            <Button onClick={onStop}>{t('Stop')}</Button>
          </div>
        </div>
      ) : (
        <Button onClick={onStop} disabled={stopping} busy={stopping}>{stopping ? t('Stopping') : t('Stop')}</Button>
      )}
    </section>
  );
}
