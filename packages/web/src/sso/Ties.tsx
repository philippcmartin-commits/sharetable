import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { TieView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { leaveFor, useOffer } from './offer.ts';
import { ProviderButtons } from './ProviderButtons.tsx';
import styles from './Sso.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' });
/** How it came to be connected. */
const WAY: Record<TieView['via'], string> = {
  self: t('You connected it.'), invite: t('Connected when you accepted your invite.'), address: t('Connected by your email address, as an admin has set it up.'),
};

/** In the own account. Nothing where no provider is connected with this server. */
export function Ties({ onChanged }: { onChanged: () => void }) {
  const offer = useOffer();
  const loaded = useLoad('own-ties', () => call('listTies'));
  const [removing, setRemoving] = useState<TieView | null>(null);
  if (!offer || (offer.providers.length === 0 && !loaded.data?.ties.length)) return null;
  const open = offer.providers.filter(({ id }) => !loaded.data?.ties.some(({ provider }) => provider.id === id));
  return (
    <section className={styles['section']} aria-labelledby="ties-title">
      <h2 id="ties-title">{t('Signing in with a provider')}</h2>
      {loaded.state === 'loading' && <Loading what={t('Loading what is connected')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && (
        <>
          {!loaded.data.hasPassword && <p>{t('You have no password. You can set one above, so that you still get in when a provider doesn’t work.')}</p>}
          {loaded.data.ties.length > 0 && (
            <ul className={styles['list']}>
              {loaded.data.ties.map((tie) => (
                <li key={tie.id} className={styles['item']}>
                  <div className={styles['what']}>
                    <strong>{tie.provider.name}</strong>
                    {tie.email && <span>{tie.email}</span>}
                    <span className={styles['small']}>{WAY[tie.via]} {tie.lastUsedAt ? t('Last used: {when}', { when: WHEN.format(new Date(tie.lastUsedAt)) }) : t('Last used: never')}</span>
                  </div>
                  <Button onClick={() => { setRemoving(tie); }} aria-label={t('Disconnect {name}', { name: tie.provider.name })}>{t('Disconnect')}</Button>
                </li>
              ))}
            </ul>
          )}
          {open.length > 0 && (
            <>
              <p>{t('Connect your account there, and you can sign in with it from then on.')}</p>
              <ProviderButtons offer={offer} providers={open} text={(name) => t('Connect {name}', { name })} begin={async (providerId) => { leaveFor(await call('startSsoTie', { body: { providerId } })); }} />
            </>
          )}
        </>
      )}
      {removing && (
        <Sure title={t('Disconnect {name}?', { name: removing.provider.name })} text={t('You can’t sign in with it any more. On all other devices you are signed out.')} button={t('Disconnect')} onClose={() => { setRemoving(null); }}
          onYes={async () => { await call('removeTie', { params: { tieId: removing.id } }); loaded.reload(); onChanged(); say(t('The account is disconnected.')); }} />
      )}
    </section>
  );
}
