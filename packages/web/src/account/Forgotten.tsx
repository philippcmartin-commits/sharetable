import { useState } from 'react';
import { t } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { Front } from './Front.tsx';

/** Asks for a mail with a link for a new password. Says the same for every address, because nobody here learns who has an account. */
export function Forgotten({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [isAsked, setAsked] = useState(false);
  const { busy, submit, error } = useSubmit(async () => { await call('askNewPassword', { body: { email } }); setAsked(true); });
  const back = <Button wide onClick={onBack}>{t('Back to signing in')}</Button>;
  if (isAsked) {
    return (
      <Front title={t('Look into your mailbox')} below={t('Nothing there after a few minutes? Look into the folder for spam, or ask an admin for a link.')}>
        <p role="status">{t('If somebody has an account with {email}, an email is on its way. It says how to go on.', { email: email.trim() })}</p>
        {back}
      </Front>
    );
  }
  return (
    <Front title={t('Forgot your password?')} below={t('One email an hour for each account.')}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={t('Email')} type="email" autoComplete="username" required autoFocus value={email} onChange={setEmail} hint={t('You get a link with which you set a new password.')} />
        <FormError>{error}</FormError>
        <Button look="main" type="submit" busy={busy} wide>{t('Send the email')}</Button>
        {back}
      </form>
    </Front>
  );
}
