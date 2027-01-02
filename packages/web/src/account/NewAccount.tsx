import { useState } from 'react';
import { t } from '@toastable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { InviteWith } from '../sso/SignInWith.tsx';
import { useOffer } from '../sso/offer.ts';
import { goTo } from '../state/place.ts';
import type { Place, Purpose } from '../state/place.ts';
import { sessionBegun } from '../state/session.ts';
import { Front } from './Front.tsx';
import styles from './Front.module.css';
import { FormError } from '../parts/FormError.tsx';
import { InviteForAccount } from './InviteForAccount.tsx';

export const PASSWORD_HINT = t('At least 12 characters. A few words in a row are easy to remember.');
const done = async (next: Place = { page: 'home' }): Promise<void> => { goTo(next, { replace: true }); await sessionBegun(); };

/** The very first account, with the code that the server wrote on its screen. The first steps follow. */
export function Setup({ secret, purpose }: { secret: string; purpose: Purpose | null }) {
  const [code, setCode] = useState(secret);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const canLook = useLoad('setup', () => call('setupState')).data?.canLook === true;
  const [looks, setLooks] = useState(true);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    await call('setup', { body: { code: code.trim(), email, name, password } });
    // The account is there. That one can be switched on later as well.
    if (canLook && looks) await call('updateSettings', { body: { askForUpdates: true } }).catch(() => {});
    await done({ page: 'firstSteps', purpose, step: null, secret: '' });
  });
  return (
    <Front title={t('Set up Toastable')} below={t('This account can manage users and settings. You can give others the same rights later.')}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={t('Setup code')} hint={t('The server shows it in its window when it starts.')} autoComplete="off" required autoFocus={!secret} value={code} onChange={setCode} error={errorAt('code')} />
        <TextField label={t('Your name')} autoComplete="name" required autoFocus={Boolean(secret)} value={name} onChange={setName} error={errorAt('name')} />
        <TextField label={t('Email')} type="email" autoComplete="username" required value={email} onChange={setEmail} error={errorAt('email')} />
        <TextField label={t('Password')} type="password" autoComplete="new-password" required hint={PASSWORD_HINT} value={password} onChange={setPassword} error={errorAt('password')} />
        {canLook && (
          <label className={styles['choice']}>
            <input type="checkbox" checked={looks} aria-describedby="looks" onChange={({ target }) => { setLooks(target.checked); }} />
            <span>{t('Tell me when there is a newer version')}<small id="looks">
              {t('Once a day, Toastable asks the page of the project on GitHub, which sees the internet address of this computer. Nothing is installed until you press Update.')}
            </small></span>
          </label>
        )}
        <FormError>{error}</FormError>
        <Button look="main" type="submit" busy={busy} wide>{t('Create account')}</Button>
      </form>
    </Front>
  );
}
export function AcceptInvite({ secret }: { secret: string }) {
  const invite = useLoad(secret, () => call('inviteInfo', { body: { secret } }));
  const offer = useOffer();
  if (invite.state === 'loading') return <Loading />;
  if (invite.state === 'failed') {
    // Only these answers are about the invite: it isn't there, or a part of the link is missing. All others are about the moment, and the invite may be fine.
    if (invite.error instanceof ApiError && (invite.error.code === 'notFound' || invite.error.code === 'invalidRequest')) {
      return <Front title={t("This invite doesn't work")}><p>{t('It was used already, withdrawn or is too old. Ask for a new one.')}</p></Front>;
    }
    return <Front title={t("Your invite can't be opened now")}><Failed error={invite.error} onRetry={invite.reload} /></Front>;
  }
  if (invite.data.hasAccount) return <InviteForAccount secret={secret} email={invite.data.email} to={invite.data.to} offer={offer} />;
  return <NewPerson secret={secret} invite={invite.data} offer={offer} />;
}
/** Makes the account, or chooses the password of one that was set up already. */
function NewPerson({ secret, invite, offer }: { secret: string; invite: { email: string; to: string | null; name: string | null }; offer: ReturnType<typeof useOffer> }) {
  const isThere = invite.name !== null;
  const [name, setName] = useState(invite.name ?? '');
  const [password, setPassword] = useState('');
  const { busy, submit, error, errorAt } = useSubmit(async () => { await call('acceptInvite', { body: { secret, name, password } }); await done(); });
  const title = invite.to !== null ? t('You are invited to “{name}”', { name: invite.to }) : isThere ? t('Your account is ready') : t('Create your account');
  return (
    <Front title={title} below={isThere ? t('Your account is set up already. Choose a password, and you are in.') : invite.to === null ? undefined : t('Create your account, and it opens.')}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={t('Email')} type="email" autoComplete="username" readOnly value={invite.email} onChange={() => {}} />
        <TextField label={t('Your name')} autoComplete="name" required autoFocus={!isThere} value={name} onChange={setName} error={errorAt('name')} />
        {offer?.passwordsOff !== true && (
          <>
            <TextField label={t('Password')} type="password" autoComplete="new-password" required autoFocus={isThere} hint={PASSWORD_HINT} value={password} onChange={setPassword} error={errorAt('password')} />
            <FormError>{error}</FormError>
            <Button look="main" type="submit" busy={busy} wide>{isThere ? t('Save password') : t('Create account')}</Button>
          </>
        )}
      </form>
      <InviteWith offer={offer} secret={secret} name={name} />
    </Front>
  );
}
/** Behind a link from an admin or a mail, or with a code made at the server. */
export function ResetPassword({ secret, onDone }: { secret: string; onDone: () => void }) {
  const [code, setCode] = useState(secret);
  const [password, setPassword] = useState('');
  const { busy, submit, error, errorAt } = useSubmit(async () => { 
    try { await call('resetPassword', { body: { secret: code.trim(), password } }); } catch (failed) {
      if (failed instanceof ApiError && failed.code === 'notFound') throw new Error(t('This link was used already or is too old. Ask for a new one.'), { cause: failed });
      throw failed;
    }
    onDone();
  });
  return (
    <Front title={t('Set a new password')}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        {!secret && <TextField label={t('Code')} autoComplete="off" required autoFocus value={code} onChange={setCode} />}
        <TextField label={t('New password')} type="password" autoComplete="new-password" required autoFocus={Boolean(secret)} hint={PASSWORD_HINT} value={password} onChange={setPassword} error={errorAt('password')} />
        <FormError>{error}</FormError>
        <Button look="main" type="submit" busy={busy} wide>{t('Save password')}</Button>
      </form>
    </Front>
  );
}
