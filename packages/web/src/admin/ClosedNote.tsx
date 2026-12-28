import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Go } from '../shell/Go.tsx';
import { signedInAs } from '../state/session.ts';
import styles from './Network.module.css';

/** Where somebody is invited while nobody can come from another computer. `children`: what that means here. */
export const ClosedNote = ({ children }: { children?: ReactNode }) => (
  <div role="note" className={styles['problem']}>
    <p>{t('From another computer nobody can reach this ShareTable yet, also not with an invite.')} {children}</p>
    {signedInAs()?.canManageSettings === true ? <p><Go to={{ page: 'admin', section: 'network' }}>{t('Let others in under “Network”')}</Go></p> : <p>{t('Ask somebody who manages the settings to let others in.')}</p>}
  </div>
);
