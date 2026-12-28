import { useState } from 'react';
import { t } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { SignInWith } from '../sso/SignInWith.tsx';
import { useOffer } from '../sso/offer.ts';
import { sessionBegun } from '../state/session.ts';
import { Forgotten } from './Forgotten.tsx';
import { Front } from './Front.tsx';

export function SignIn({ note }: { note?: string }) {
  const offer = useOffer();
  const [isForgotten, setForgotten] = useState(false);
  if (isForgotten) return <Forgotten onBack={() => { setForgotten(false); }} />;
  const forgotten = offer?.newPasswordByMail
    ? <Button look="quiet" onClick={() => { setForgotten(true); }}>{t('Forgot your password?')}</Button>
    : t('Forgot your password? Ask an admin for a link to set a new one.');
  return (
    <Front title={t('Sign in to ShareTable')} below={forgotten}>
      {note && <p role="status">{note}</p>}
      <SignInForm />
      <SignInWith offer={offer} />
    </Front>
  );
}
/** `email`: only this person. The field for a code appears only when the account has an authenticator app. */
export function SignInForm({ email: fixed }: { email?: string }) {
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const { busy, submit, error } = useSubmit(async () => {
    try { await call('signIn', { body: { email: fixed ?? typed, password, ...(code ? { code } : {}) } }); } catch (failed) {
      if (failed instanceof ApiError && failed.code === 'secondFactorNeeded' && code === null) { setCode(''); return; }
      throw failed;
    }
    await sessionBegun();
  });
  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <TextField label={t('Email')} type="email" autoComplete="username" required autoFocus={!fixed} readOnly={fixed !== undefined} value={fixed ?? typed} onChange={setTyped} />
      <TextField label={t('Password')} type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
      {code !== null && <TextField label={t('Code')} hint={t('From your authenticator app, or one of your recovery codes.')} autoComplete="one-time-code" autoFocus value={code} onChange={setCode} />}
      <FormError>{error}</FormError>
      <Button look="main" type="submit" busy={busy} wide>{t('Sign in')}</Button>
    </form>
  );
}
