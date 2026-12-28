import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { SessionInfo, TiesAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { useLoad } from '../parts/useLoad.ts';
import { signedInAs, useSession } from '../state/session.ts';
import { useOffer } from './offer.ts';
import { ProviderButtons } from './ProviderButtons.tsx';
import styles from './Sso.module.css';

/** How this person can show who they are. null: not known yet, then the password is asked for. */
export const useWays = (): TiesAnswer | null => useLoad('own-ways', () => call('listTies')).data;

/** Whether the person has shown since `before` who they are, wherever that was. */
export const isShown = (until: SessionInfo['confirmedUntil'], before: SessionInfo['confirmedUntil'], now = Date.now()): boolean => until !== null && until !== before && Date.parse(until) > now;

/** In the question for the password: signs in at the provider once more, in a new tab. When that is done, this one goes on by itself. */
export function ConfirmWith({ ways, onDone }: { ways: TiesAnswer | null; onDone: () => void }) {
  const offer = useOffer();
  const session = useSession();
  const before = useRef(signedInAs()?.confirmedUntil ?? null);
  const [isOpen, setIsOpen] = useState(false);
  const until = session.state === 'signedIn' ? session.info.confirmedUntil : null;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { if (isShown(until, before.current)) done.current(); }, [until]);
  const providers = offer?.providers.filter(({ id }) => ways?.ties.some(({ provider }) => provider.id === id)) ?? [];
  if (!offer || providers.length === 0) return ways?.hasPassword === false && offer ? <p>{t('You have no password, and your provider is not connected with this server any more. Ask an admin for a link to set a password.')}</p> : null;
  return (
    <div className={styles['with']}>
      {ways?.hasPassword !== false && <p className={styles['or']}>{t('or')}</p>}
      <ProviderButtons offer={offer} providers={providers} text={(name) => t('Show it with {provider}, in a new tab', { provider: name })} begin={async (providerId) => {
        // Now, because later the browser would take it for an advertisement.
        const tab = window.open('', '_blank');
        if (!tab) throw new Error(t('Your browser didn’t open a new tab. Allow it for this page and try again.'));
        try {
          const { address } = await call('startSsoConfirm', { body: { providerId } });
          tab.opener = null;
          tab.location.replace(address);
          setIsOpen(true);
        } catch (error) { tab.close(); throw error; }
      }} />
      {isOpen && <p role="status" className={styles['small']}>{t('Sign in there. After that it goes on here by itself.')}</p>}
    </div>
  );
}
