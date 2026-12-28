import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { BackupsAnswer } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { loadSession } from '../state/session.ts';
import { waitingText } from './backupTexts.ts';
import styles from './Backups.module.css';

const day = (at: string): string => new Date(at).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });

/** After a backup was brought back. The original may still be running somewhere, and nobody but a person can know that. */
export function BackupPause({ restored, onEnd }: { restored: NonNullable<BackupsAnswer['restored']>; onEnd: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const { copyFrom, automations } = restored;
  const end = async (): Promise<void> => {
    await onEnd();
    say(t('This is the one to go on with. Everything works again.'));
    await loadSession();
  };
  return (
    <section className={styles['pause']} aria-label={t('Restored backup')}>
      <h3>{t('This is a restored backup')}</h3>
      <p>{t('It shows everything as it was on {day}. You can look around and work in it.', { day: day(copyFrom) })}</p>
      <p>{t('{what} wait, because the old ShareTable may still be running and would do the same things a second time.', { what: waitingText(automations) })}</p>
      <div><Button look="main" onClick={() => { setAsking(true); }}>{t('Go on with this one')}</Button></div>
      {asking && (
        <Sure title={t('Go on with this one?')} button={t('Go on with this one')} onYes={end} onClose={() => { setAsking(false); }}
          text={t('Make sure that the old ShareTable doesn’t run any more. Automations that were on start again with what happens from now on, and emails and daily backups too.')} />
      )}
    </section>
  );
}
