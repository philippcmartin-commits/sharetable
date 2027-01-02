import { useState } from 'react';
import { t } from '@toastable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { loadSession, signOut } from '../state/session.ts';
import { Front } from './Front.tsx';
import styles from './Front.module.css';
import { RecoveryCodes } from './RecoveryCodes.tsx';
import { TotpSetup } from './TotpSetup.tsx';

/** Stands in place of the whole app while this account needs an authenticator app and has none: until then the server answers nothing else. */
export function NeedsApp() {
  const [setup, setSetup] = useState<{ secret: string; link: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useSubmit(async () => { setSetup(await call('startTotp')); });
  const leave = useSubmit(signOut);
  return (
    <Front title={t('One more step')}>
      {codes !== null ? <p>{t('The authenticator app is set up.')}</p> : setup !== null ? (
        <TotpSetup {...setup} replacing={false} onCancel={() => { setSetup(null); }} onFinished={setCodes} />
      ) : (
        <>
          <p>{t('Your account needs an authenticator app on your phone. When you sign in, you enter a code from it besides your password. If you use such an app for other accounts already, take the same one.')}</p>
          <FormError>{start.error ?? leave.error}</FormError>
          <div className={styles['steps']}>
            <Button look="main" busy={start.busy} wide onClick={start.submit}>{t('Set up an authenticator app')}</Button>
            <Button look="quiet" busy={leave.busy} wide onClick={leave.submit}>{t('Sign out')}</Button>
          </div>
        </>
      )}
      {codes !== null && <RecoveryCodes codes={codes} onClose={() => { void loadSession(); }} />}
    </Front>
  );
}
