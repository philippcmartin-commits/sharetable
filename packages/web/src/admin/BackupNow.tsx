import { t } from '@sharetable/shared';
import type { BackupsAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { sizeText } from '../files/fileKinds.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import type { BackupsNow } from './useBackups.ts';
import styles from './Backups.module.css';

/** A copy right now, and how far it is. */
export function BackupNow({ now: { running }, show }: Pick<BackupsNow, 'now' | 'show'>) {
  const { busy, submit, error } = useSubmit(() => show(call('takeBackup')));
  return (
    <div className={styles['take']}>
      <Button look="main" icon="copy" busy={busy} disabled={running !== null} onClick={submit}>{t('Back up now')}</Button>
      <p role="status">{running && progressText(running)}</p>
      {running && <progress aria-label={t('Backup')} max={running.totalBytes ?? undefined} value={running.totalBytes === null ? undefined : Math.min(running.doneBytes, running.totalBytes)} />}
      <FormError>{error}</FormError>
    </div>
  );
}
const progressText = ({ doneBytes, totalBytes }: NonNullable<BackupsAnswer['running']>): string =>
  (totalBytes === null ? t('Preparing the backup') : t('Backing up: {done} of {total}', { done: sizeText(Math.min(doneBytes, totalBytes)), total: sizeText(totalBytes) }));
