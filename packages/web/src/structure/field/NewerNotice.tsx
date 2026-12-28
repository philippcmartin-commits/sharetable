import { useEffect, useRef } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import type { FieldDraft } from './fieldDraft.ts';
import styles from './NewerNotice.module.css';

/** Somebody else changed the field while this dialog was open. `other`: what isn't shown at the moment, the own version or the newest state. null: not looked at yet. */
export interface Newer { shows: 'own' | 'newest'; other: FieldDraft | null }
export function NewerNotice({ newer: { shows, other }, busy, onSwitch }: { newer: Newer; busy: boolean; onSwitch: () => void }) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => { notice.current?.scrollIntoView({ block: 'nearest' }); }, [shows, other]);
  return (
    <div ref={notice} role="alert" className={styles['notice']}>
      <p>{shows === 'newest' ? t('This is the field as it is now. What you entered is kept until you close this window.')
        : other ? t('This is what you entered. If you save it, your type and settings replace the newest ones.')
          : t('Somebody else changed this field in the meantime, so nothing was saved. What you entered is still here. Look at the newest state first.')}</p>
      <Button busy={busy} onClick={onSwitch}>{shows === 'newest' ? t('Back to what I entered') : t('Show the newest state')}</Button>
    </div>
  );
}
