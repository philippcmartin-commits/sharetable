import { t } from '@sharetable/shared';
import { Kinds } from '../Kinds.tsx';
import type { HostAnswers } from './baserowTexts.ts';
import styles from '../MovingIn.module.css';

/** Files that don't lie on the Baserow server itself. Its owner chose these addresses, so a person has to agree to each. */
export function FileHosts({ hosts, answers, missing, onAnswers }: { hosts: readonly string[]; answers: HostAnswers; missing: readonly string[]; onAnswers: (answers: HostAnswers) => void }) {
  return (
    <section className={styles['part']} aria-label={t('Files on other servers')}>
      <h3>{t('Files on other servers')}</h3>
      <p className={styles['text']}>
        {t('Some files don’t lie on the Baserow server itself. To bring them along, ShareTable has to ask these servers, which then see the address of this one. Say yes only to those you know. The login is not sent to them.')}
      </p>
      {hosts.map((host, at) => (
        <div key={host} className={styles['part']}>
          <Kinds<'yes' | 'no'> legend={t('Fetch files from {host}?', { host })} name={`baserow-host-${at}`} value={answers[host] === undefined ? null : answers[host] ? 'yes' : 'no'}
            kinds={[{ kind: 'yes', title: t('Yes, bring them along') }, { kind: 'no', title: t('No, leave them there'), text: t('The report says which ones are missing.') }]}
            onChange={(kind) => { onAnswers({ ...answers, [host]: kind === 'yes' }); }} />
          {missing.includes(host) && <p className={styles['problem']}>{t('Say yes or no.')}</p>}
        </div>
      ))}
    </section>
  );
}
