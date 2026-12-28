import type { SyncLack } from '@sharetable/shared';
import { eachOnce, RIGHTS, whoHelps } from './words.ts';
import styles from './Syncs.module.css';

/** What a person would have to be allowed, and who can help. Nothing if nothing is missing. `title`: what they want to do. */
export function Missing({ title, missing }: { title: string; missing: readonly SyncLack[] }) {
  if (missing.length === 0) return null;
  return (
    <div className={styles['missing']} role="note">
      <p>{title}</p>
      <ul>{eachOnce(missing).map((lack) => <li key={lack}>{RIGHTS[lack]}</li>)}</ul>
      <p>{whoHelps(missing)}</p>
    </div>
  );
}
