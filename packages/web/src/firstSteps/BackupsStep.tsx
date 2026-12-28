import { t } from '@sharetable/shared';
import { BackupFolders } from '../admin/BackupFolders.tsx';
import { BackupNow } from '../admin/BackupNow.tsx';
import { BackupPassword } from '../admin/BackupPassword.tsx';
import type { BackupsNow } from '../admin/useBackups.ts';
import { Go } from '../shell/Go.tsx';
import styles from './FirstSteps.module.css';

const toBackups = () => <Go to={{ page: 'admin', section: 'backups' }}>{t('More choices under “Backups”')}</Go>;

/** The same parts as under "Backups".. */
export function BackupsStep({ now, show, change }: BackupsNow) {
  const { folders, hasPassword, restored } = now;
  if (restored) return <><p>{t('This ShareTable came from a backup, and backups wait until somebody says that it is the one to go on with.')}</p><p>{toBackups()}</p></>;
  const isMade = folders.some(({ lastGood }) => lastGood !== null);
  return (
    <>
      <p>{t('ShareTable makes a copy of everything each night, once it knows where to. If this computer breaks, only a copy on another disk helps, for example on a USB disk or a network drive.')}</p>
      <BackupFolders folders={folders} onChange={(paths) => change({ folders: paths })} />
      <BackupPassword now={now} onChange={(password) => change({ password })} />
      {folders.length > 0 && !isMade && (
        <p role="status">{t('No backup has been made yet. Make the first one now, so you know that it works.')}{hasPassword ? '' : ` ${t('If you want a password, set it before.')}`}</p>
      )}
      {folders.length > 0 && <BackupNow now={now} show={show} />}
      <p className={styles['small']}>{toBackups()}</p>
    </>
  );
}
