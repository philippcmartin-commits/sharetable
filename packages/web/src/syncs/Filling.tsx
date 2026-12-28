import type { SyncView } from '@sharetable/shared';
import { progressText } from './words.ts';
import styles from './Syncs.module.css';

/** How far it is with comparing all records, which is also how a new copy gets its first ones. */
export function Filling({ progress, label }: { progress: NonNullable<SyncView['progress']>; label: string }) {
  const [done, total] = 'share' in progress ? [progress.share, 1] : [progress.done, progress.total];
  return (
    <div className={styles['filling']}>
      <p>{label} <span>{progressText(progress)}</span></p>
      <progress aria-label={label} {...(total > 0 ? { max: total, value: Math.min(done, total) } : {})} />
    </div>
  );
}
