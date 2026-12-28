import { useState } from 'react';
import { SSO_MOST_PROVIDERS, SSO_RETURN, list, t, tCount } from '@sharetable/shared';
import type { SsoProviderView, SsoSettingsAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button, IconButton } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Sure } from '../parts/Sure.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { copyText } from '../parts/copyText.ts';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { ProviderDialog } from './ProviderDialog.tsx';
import styles from './Sso.module.css';

/** For whoever manages the settings: with what people sign in. */
export function SignInSettings() {
  const loaded = useLoad<SsoSettingsAnswer>('admin-sso', () => call('readSso'));
  if (loaded.state === 'loading') return <Loading what={t('Loading the settings')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return (
    <section className={styles['page']} aria-label={t('Signing in')}>
      <h2>{t('Signing in')}</h2>
      <p>{t('People can sign in with an account they already have, for example at Microsoft, Google, or a server of your own. The provider has to speak OpenID Connect.')}</p>
      <Rules now={loaded.data} onSaved={loaded.reload} />
      <Providers now={loaded.data} onChanged={loaded.reload} />
    </section>
  );
}

function Rules({ now, onSaved }: { now: SsoSettingsAnswer; onSaved: () => void }) {
  const [address, setAddress] = useState(now.address ?? now.suggestedAddress);
  const [passwordsOff, setPasswordsOff] = useState(now.passwordsOff);
  const [tried, setTried] = useState(false);
  const isAddress = /^(https:\/\/[^\s/?#@]+|http:\/\/localhost(:\d+)?)\/?$/.test(address.trim());
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    setTried(true);
    if (!isAddress) return;
    await call('setSsoRules', { body: { address, passwordsOff } });
    say(t('Saved.'));
    onSaved();
  });
  const back = `${now.address ?? address}${SSO_RETURN}`;
  const [withPassword, without] = [now.keepPassword.filter((one) => one.hasPassword), now.keepPassword.filter((one) => !one.hasPassword)].map((all) => list((all ?? []).map(({ name }) => name)));
  return (
    <form className={styles['group']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <TextField label={t('Address of this ShareTable')} type="url" required autoComplete="off" value={address} onChange={setAddress} error={tried && !isAddress ? t('Enter an address like https://tables.example.com.') : errorAt('address')}
        hint={t('As people type it. It has to begin with https://, or be http://localhost for this computer only. Signing in with a provider works at this address and nowhere else.')} />
      <div className={styles['what']}>
        <span>{t('Address for the way back')}</span>
        <span className={styles['address']}>
          <code>{back}</code>
          <IconButton icon="copy" label={t('Copy the address for the way back')} onClick={(event) => {
            void copyText(back, event.currentTarget.previousElementSibling).then((done) => { say(done ? t('Copied.') : t('Copying didn’t work. The text is selected now, so you can copy it with Ctrl+C.'), { bad: !done }); });
          }} />
        </span>
        <span className={styles['small']}>{t('Enter it at every provider. Many call it “redirect URI”.')}</span>
      </div>
      <label className={styles['check']}>
        <input type="checkbox" checked={passwordsOff} disabled={!passwordsOff && now.providers.length === 0} onChange={(event) => { setPasswordsOff(event.target.checked); }} />
        <span>
          <span>{t('Nobody signs in with a password')}</span>
          <span className={styles['small']}>{t('Except whoever owns something or manages the settings, so that there is a way in on the day when the provider doesn’t work. New people then need a provider to accept their invite.')}</span>
          {withPassword && <span className={styles['small']}>{t('They keep their password: {names}.', { names: withPassword })}</span>}
          {without && <span className={styles['small']}>{t('They could, but have no password: {names}.', { names: without })}</span>}
        </span>
      </label>
      {passwordsOff && !now.passwordsOff && now.onlyPassword > 0 && (
        <p className={styles['warn']}>{tCount(now.onlyPassword, '{count} person has only a password so far, and can’t get in after that until they are connected.',
          '{count} people have only a password so far, and can’t get in after that until they are connected.')}</p>
      )}
      <FormError>{error}</FormError>
      <div><Button look="main" type="submit" busy={busy} disabled={now.address === address.trim() && now.passwordsOff === passwordsOff}>{t('Save')}</Button></div>
    </form>
  );
}

function Providers({ now, onChanged }: { now: SsoSettingsAnswer; onChanged: () => void }) {
  const [open, setOpen] = useState<SsoProviderView | 'new' | null>(null);
  const [removing, setRemoving] = useState<SsoProviderView | null>(null);
  return (
    <div className={styles['group']}>
      <h3>{t('Providers')}</h3>
      {now.address === null && <p className={styles['warn']}>{t('Save the address of this ShareTable first. Until then nobody sees a provider.')}</p>}
      {now.providers.length === 0 ? <p>{t('No provider is connected.')}</p> : (
        <ul className={styles['list']}>
          {now.providers.map((provider) => (
            <li key={provider.id} className={styles['item']}>
              <div className={styles['what']}>
                <strong>{provider.name}</strong>
                <span className={styles['small']}>{provider.issuer}</span>
                <span className={styles['small']}>{tCount(provider.people, '{count} person is connected.', '{count} people are connected.')}
                  {provider.onlyWay > 0 && ` ${tCount(provider.onlyWay, '{count} of them has no other way in.', '{count} of them have no other way in.')}`}</span>
                {provider.byAddress && <span className={styles['small']}>{provider.makesAccounts ? t('Opens and makes accounts by the email address: {domains}', { domains: list(provider.domains) })
                    : t('Opens accounts by the email address: {domains}', { domains: list(provider.domains) })}</span>}
                {provider.needsSecret && <span className={styles['warn']}>{t('The secret was lost when a backup was restored. Enter it again, until then nobody can sign in with this provider.')}</span>}
              </div>
              <div className={styles['actions']}>
                <Button aria-label={t('Change {name}', { name: provider.name })} onClick={() => { setOpen(provider); }}>{t('Change')}</Button>
                <Button aria-label={t('Remove {name}', { name: provider.name })} onClick={() => { setRemoving(provider); }}>{t('Remove')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div><Button icon="plus" disabled={now.providers.length >= SSO_MOST_PROVIDERS} onClick={() => { setOpen('new'); }}>{t('Connect a provider')}</Button></div>
      {open && <ProviderDialog known={open === 'new' ? null : open} onClose={() => { setOpen(null); }} onSaved={() => { say(t('Saved.')); onChanged(); }} />}
      {removing && (
        <Sure title={t('Remove {name}?', { name: removing.name })} button={t('Remove')} onClose={() => { setRemoving(null); }} onYes={async () => { await call('removeSsoProvider', { params: { providerId: removing.id } }); onChanged(); }}
          text={t('Nobody can sign in with it any more, and whoever did is signed out. All connections with it are gone, also if you add it again.')} />
      )}
    </div>
  );
}
