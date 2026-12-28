import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { SsoProviderView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { signedInAs } from '../state/session.ts';
import { formOf, inputOf, losesPeople, missingIn, needsSecret } from './providerForm.ts';
import type { ProviderForm } from './providerForm.ts';
import styles from './Sso.module.css';

const Check = ({ checked, disabled = false, title, text, onChange }: { checked: boolean; disabled?: boolean; title: string; text: ReactNode; onChange: (checked: boolean) => void }) => (
  <label className={styles['check']}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => { onChange(event.target.checked); }} />
    <span><span>{title}</span><span className={styles['small']}>{text}</span></span>
  </label>
);

/** `known` null: a new one. */
export function ProviderDialog({ known, onClose, onSaved }: { known: SsoProviderView | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => formOf(known));
  const [tried, setTried] = useState(false);
  const edit = (patch: Partial<ProviderForm>): void => { setForm((before) => ({ ...before, ...patch })); };
  const missing = missingIn(form, known);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    setTried(true);
    if (Object.keys(missing).length > 0) return;
    const body = inputOf(form);
    await (known ? call('changeSsoProvider', { params: { providerId: known.id }, body }) : call('addSsoProvider', { body }));
    onSaved();
    onClose();
  });
  const problem = (name: keyof typeof missing): string | null => (tried ? missing[name] ?? null : null) ?? errorAt(name);
  // Whoever decides which accounts an address opens decides about people.
  const mayReach = signedInAs()?.canManageUsers === true;
  return (
    <Dialog title={known ? t('Change {name}', { name: known.name }) : t('Connect a provider')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{known ? t('Save') : t('Connect')}</Button></>}>
      <TextField label={t('Name')} hint={t('It stands on the button, for example “Sign in with Example Company”.')} required autoComplete="off" value={form.name} onChange={(name) => { edit({ name }); }} error={problem('name')} />
      <TextField label={t('Issuer')} type="url" hint={t('How the provider calls itself, sign by sign. For example https://login.example.com/realms/company')} required autoComplete="off"
        value={form.issuer} onChange={(issuer) => { edit({ issuer }); }} error={problem('issuer')} />
      {losesPeople(form, known) && <p className={styles['warn']}>{t('With another issuer nobody is connected with this provider any more, and whoever signed in with it is signed out.')}</p>}
      <TextField label={t('Client ID')} hint={t('The provider gives it to you, together with the secret, when you add ShareTable there.')} required autoComplete="off"
        value={form.clientId} onChange={(clientId) => { edit({ clientId }); }} error={problem('clientId')} />
      <TextField label={t('Client secret')} type="password" autoComplete="new-password"
        hint={needsSecret(form, known) ? t('It is stored encrypted and never shown again.') : t('Empty: it stays as it is.')} value={form.secret} onChange={(secret) => { edit({ secret }); }} error={problem('secret')} />
      <Check checked={form.ownNetwork} title={t('It runs in my own network')} text={t('Otherwise ShareTable only asks servers on the internet. This opens exactly the address above.')} onChange={(ownNetwork) => { edit({ ownNetwork }); }} />
      <Check checked={form.checksSecondFactor} title={t('It asks everybody for a second factor')}
        text={t('Then ShareTable doesn’t ask for its own code. Only tick this if nobody there gets in with a password alone.')} onChange={(checksSecondFactor) => { edit({ checksSecondFactor }); }} />
      <fieldset className={styles['choices']}>
        <legend>{t('Who gets in')}</legend>
        <p>{t('Whoever accepts an invite with this provider, or connects it in their own account.')}</p>
        <Check checked={form.byAddress} disabled={!mayReach && !form.byAddress} title={t('Also whoever has the email address of an account here')} onChange={(byAddress) => { edit({ byAddress }); }}
          text={mayReach ? t('Not for people who manage users, settings or access, or who own something. They connect it themselves.') : t('Only somebody who also manages users can switch this on.')} />
        {form.byAddress && (
          <div className={styles['below']}>
            <TextField label={t('Only addresses of these domains')} hint={t('For example example.com, example.org. Domains below them don’t count.')} required autoComplete="off"
              value={form.domains} onChange={(domains) => { edit({ domains }); }} error={problem('domains')} />
            <Check checked={form.makesAccounts} title={t('Make an account for whoever has none')} text={t('Without any rights, until somebody gives them some.')} onChange={(makesAccounts) => { edit({ makesAccounts }); }} />
            <Check checked={form.confirmsAddresses} title={t('All addresses there are confirmed')}
              text={t('Some providers don’t say whether they are. Only tick this if nobody there can enter an address on their own: otherwise they could open the account of somebody else here.')}
              onChange={(confirmsAddresses) => { edit({ confirmsAddresses }); }} />
          </div>
        )}
      </fieldset>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
