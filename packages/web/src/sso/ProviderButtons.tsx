import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, SsoOffer } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Say } from '../parts/Say.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import styles from './Sso.module.css';

/** `text`: what stands on the button of a provider. `begin`: goes there. */
export function ProviderButtons({ offer, providers = offer.providers, text, begin }: {
  offer: SsoOffer; providers?: SsoOffer['providers']; text: (name: string) => string; begin: (providerId: Id<'provider'>) => Promise<void>;
}) {
  const wanted = useRef<Id<'provider'> | null>(null);
  const [busyWith, setBusyWith] = useState<string | null>(null);
  const { busy, submit, error } = useSubmit(async () => { if (wanted.current) await begin(wanted.current); });
  // The provider only sends people back to the address that an admin has entered.
  if (offer.address !== null && offer.address !== location.origin) {
    const { address } = offer;
    return <p className={styles['small']}><Say text="With a provider this only works at {address}." address={<a href={address}>{address}</a>} /></p>;
  }
  return (
    <div className={styles['buttons']}>
      {providers.map(({ id, name }) => (
        <Button key={id} wide busy={busy && busyWith === id} disabled={busy && busyWith !== id} onClick={() => { wanted.current = id; setBusyWith(id); submit(); }}>{text(name)}</Button>
      ))}
      <FormError>{error}</FormError>
    </div>
  );
}
/** On the button of a provider wherever somebody signs in. */
export const signInText = (name: string): string => t('Sign in with {provider}', { provider: name });
