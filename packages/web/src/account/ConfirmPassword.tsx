import { useState } from 'react';
import { t } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { ConfirmWith, useWays } from '../sso/ConfirmWith.tsx';
import { passwordQuestion, signedInAs } from '../state/session.ts';
import { useStore } from '../state/store.ts';
import { FormError } from '../parts/FormError.tsx';

/** Asks for the password when a request needs it. The request goes on by itself afterwards. */
export function ConfirmPassword() {
  const answer = useStore(passwordQuestion);
  return answer && <Question onAnswer={answer} />;
}
function Question({ onAnswer }: { onAnswer: (entered: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(signedInAs()?.secondFactor ? '' : null);
  const ways = useWays();
  // Made through a provider. There is nothing they could type.
  const hasPassword = ways?.hasPassword !== false;
  const { busy, submit, error } = useSubmit(async () => {
    try { await call('confirmPassword', { body: { password, ...(code ? { code } : {}) } }); } catch (failed) {
      if (failed instanceof ApiError && failed.code === 'secondFactorNeeded' && code === null) { setCode(''); return; }
      throw failed;
    }
    onAnswer(true);
  });
  return (
    <Dialog title={hasPassword ? t('Enter your password again') : t('Show once more who you are')} onClose={() => { onAnswer(false); }} onSubmit={() => { if (hasPassword) submit(); }}
      actions={<><Button onClick={() => { onAnswer(false); }}>{t('Cancel')}</Button>{hasPassword && <Button look="main" type="submit" busy={busy}>{t('Continue')}</Button>}</>}>
      <p>{t("This change is sensitive. You won't be asked again for the next 10 minutes.")}</p>
      {hasPassword && <input className="unseen" type="email" autoComplete="username" readOnly tabIndex={-1} aria-hidden="true" value={signedInAs()?.user.email ?? ''} />}
      {hasPassword && <TextField label={t('Password')} type="password" autoComplete="current-password" autoFocus required value={password} onChange={setPassword} />}
      {hasPassword && code !== null && <TextField label={t('Code')} hint={t('From your authenticator app, or a recovery code.')} autoComplete="one-time-code" value={code} onChange={setCode} />}
      <FormError>{error}</FormError>
      <ConfirmWith ways={ways} onDone={() => { onAnswer(true); }} />
    </Dialog>
  );
}
