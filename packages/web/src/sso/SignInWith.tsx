import { t } from '@sharetable/shared';
import type { SsoOffer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { keepPlace, leaveFor, useOffer } from './offer.ts';
import { ProviderButtons, signInText } from './ProviderButtons.tsx';
import styles from './Sso.module.css';

/** Below the form to sign in. Nothing if no provider is connected. */
export function SignInWith({ offer }: { offer: SsoOffer | null }) {
  if (!offer || offer.providers.length === 0) return null;
  return (
    <div className={styles['with']}>
      <p className={styles['or']}>{t('or')}</p>
      {offer.passwordsOff && <p className={styles['small']}>{t('Here everybody signs in this way. Only whoever looks after this server still has a password.')}</p>}
      <ProviderButtons offer={offer} text={signInText} begin={async (providerId) => { const leaving = await call('startSsoSignIn', { body: { providerId } }); keepPlace(); leaveFor(leaving); }} />
    </div>
  );
}
/** Over a page with something that isn't saved. In a new tab nothing of it is lost, and this one hears of the new session. */
export function SignInElsewhere() {
  const offer = useOffer();
  if (!offer || offer.providers.length === 0) return null;
  return <Button wide onClick={() => { window.open('/', '_blank', 'noopener'); }}>{t('Sign in with a provider, in a new tab')}</Button>;
}
/** For an invite. `name`: what the person has written so far. */
export function InviteWith({ offer, secret, name }: { offer: SsoOffer | null; secret: string; name: string }) {
  if (!offer || offer.providers.length === 0) return null;
  return (
    <div className={styles['with']}>
      {!offer.passwordsOff && <p className={styles['or']}>{t('or without a password')}</p>}
      <ProviderButtons offer={offer} text={signInText} begin={async (providerId) => { leaveFor(await call('startSsoInvite', { body: { providerId, secret, name } })); }} />
    </div>
  );
}
