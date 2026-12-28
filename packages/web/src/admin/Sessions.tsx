import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { SessionView, UserView } from '@sharetable/shared';
import { deviceName } from '../account/deviceName.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Sure } from '../parts/Sure.tsx';
import { useLoad } from '../parts/useLoad.ts';
import styles from './Users.module.css';

const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'medium' });

/** Where a person is signed in, and ending one of these sessions. */
export function Sessions({ user, onClose }: { user: UserView; onClose: () => void }) {
  const loaded = useLoad<SessionView[]>(`admin-sessions-${user.id}`,
    async () => (await call('listSessions', { params: { userId: user.id } })).sessions);
  const [ending, setEnding] = useState<SessionView | null>(null);
  const sessions = loaded.state === 'ready' ? loaded.data : null;
  return (
    <>
      <Dialog title={t('Sessions of {name}', { name: user.name })} onClose={onClose}>
        {!sessions && (loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />)}
        {sessions?.length === 0 && <p>{t('No open sessions.')}</p>}
        {sessions?.map((session) => (
          <div key={session.id} className={styles['session']}>
            <p><strong>{deviceName(session.device)}</strong>{session.current && <span className={styles['small']}> {t('This session')}</span>}</p>
            <p className={styles['small']}>
              {[session.address, session.lastUsedAt && t('Last used {when}', { when: when.format(new Date(session.lastUsedAt)) })].filter(Boolean).join(' · ')}
            </p>
            <Button look="quiet" icon="cross" aria-label={t('End the session of {name}: {device}', { name: user.name, device: deviceName(session.device) })} onClick={() => { setEnding(session); }}>{t('End|a session')}</Button>
          </div>
        ))}
      </Dialog>
      {/* Beside the other dialog and not in it, because a form can't stand in a form. */}
      {ending && (
        <Sure title={t('End this session?')} button={t('End session')}
          text={ending.current ? t('This is the session you are using. You will be signed out here and have to sign in again.')
            : t('{name} will be signed out there ({device}) and has to sign in again.', { name: user.name, device: deviceName(ending.device) })}
          onYes={() => call('endSession', { params: { userId: user.id, sessionId: ending.id } }).then(loaded.reload)} onClose={() => { setEnding(null); }} />
      )}
    </>
  );
}
