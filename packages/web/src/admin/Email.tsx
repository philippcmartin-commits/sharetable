import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { MailServerAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { EmailLog } from './EmailLog.tsx';
import { EmailSettings } from './EmailSettings.tsx';
import styles from './Email.module.css';

/** The mail server and the log of deliveries. */
export function Email() {
  const loaded = useLoad<MailServerAnswer>('admin-mail-server', () => call('readMailServer'));
  const [version, setVersion] = useState(0);
  if (loaded.state === 'loading') return <Loading what={t('Loading email settings')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return (
    <section className={styles['section']} aria-label={t('Email')}>
      <h2>{t('Email')}</h2>
      <EmailSettings server={loaded.data.server} onLogged={() => { setVersion((now) => now + 1); }} />
      <EmailLog key={version} />
    </section>
  );
}
