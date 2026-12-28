import { locale, t } from '@sharetable/shared';
import type { SessionView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { deviceName } from './deviceName.ts';
import styles from './Sessions.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });

export function Sessions() {
  const loaded = useLoad('ownSessions', () => call('listOwnSessions').then((answer) => answer.sessions));
  return (
    <section className={styles['section']} aria-labelledby="sessions-title">
      <h2 id="sessions-title">{t('Where you are signed in')}</h2>
      {loaded.state === 'loading' && <Loading what={t('Loading sessions')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && (loaded.data.length === 0
        ? <p className={styles['note']}>{t('No signed-in devices were found.')}</p>
        : (
          <ul className={styles['list']}>
            {loaded.data.map((session) => <Session key={session.id} session={session} onEnded={loaded.reload} />)}
          </ul>
        ))}
    </section>
  );
}
function Session({ session, onEnded }: { session: SessionView; onEnded: () => void }) {
  const end = (): void => {
    tell(call('endOwnSession', { params: { sessionId: session.id } }).then(() => {
      onEnded();
      say(t('Signed out on that device.'));
    }));
  };
  return (
    <li className={styles['item']}>
      <div className={styles['what']}>
        <p className={styles['device']}>
          <strong>{deviceName(session.device)}</strong>
          {session.current && <span className={styles['current']}>{t('this device')}</span>}
        </p>
        <p className={styles['meta']}>
          <Say text="Last used {when}" when={<time dateTime={session.lastUsedAt}>{WHEN.format(new Date(session.lastUsedAt))}</time>} />
        </p>
        <p className={styles['meta']}>{session.address ? t('Address: {address}', { address: session.address }) : t('Address: not recorded')}</p>
      </div>
      {!session.current && <Button onClick={end} aria-label={t('Sign out on {device}', { device: deviceName(session.device) })}>{t('Sign out')}</Button>}
    </li>
  );
}
