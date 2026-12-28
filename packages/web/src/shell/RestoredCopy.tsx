import { t } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import { Say } from '../parts/Say.tsx';
import { Go } from './Go.tsx';
import styles from './ViewingAs.module.css';

/** For whoever manages the settings, above every page: nothing starts by itself until one of them has decided. */
export function RestoredCopy() {
  return (
    <div role="region" aria-label={t('Restored backup')} className={styles['bar']}>
      <Icon name="clock" />
      <p><Say text="This is a restored backup. Automations, emails and backups wait. <link>Decide how it goes on</link>" link={(words) => <Go to={{ page: 'admin', section: 'backups' }}>{words}</Go>} /></p>
    </div>
  );
}
