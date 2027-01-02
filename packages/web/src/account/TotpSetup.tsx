import { useState } from 'react';
import { t } from '@toastable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { groupSecret } from './codes.ts';
import { FormError } from '../parts/FormError.tsx';
import { QrCode } from '../parts/QrCode.tsx';
import styles from './TotpSetup.module.css';

/** Scan the code or type the key, then enter a code from the app. */
export function TotpSetup({ secret, link, replacing, onCancel, onFinished }: {
  secret: string; link: string; replacing: boolean; onCancel: () => void; onFinished: (recoveryCodes: string[]) => void;
}) {
  const [code, setCode] = useState('');
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    const answer = await call('finishTotp', { body: { code } });
    onFinished(answer.recoveryCodes);
  });
  return (
    <form className={styles['setup']} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <p>
        {replacing
          ? t('Scan this code to set up a new authenticator app. The old one works until you enter the code.')
          : t('Scan this code with an authenticator app, or type the key below.')}
      </p>
      <div className={styles['qr']}>
        <QrCode text={link} label={t('QR code for your authenticator app')} otherwise={t('The QR code is too large. Type the key below in your app instead.')} />
      </div>
      <p className={styles['here']}><a href={link}>{t('The app is on this device: open it there')}</a></p>
      <p className={styles['key']}><span>{t('Key')}</span> <code>{groupSecret(secret)}</code></p>
      <div className={styles['form']}>
        <TextField label={t('Code')} hint={t('The six digits from your authenticator app.')} autoComplete="one-time-code"
          inputMode="numeric" required autoFocus value={code} onChange={setCode} error={errorAt('code')} />
      </div>
      <FormError>{error}</FormError>
      <div className={styles['actions']}>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
        <Button look="main" type="submit" busy={busy}>{replacing ? t('Confirm') : t('Turn on')}</Button>
      </div>
    </form>
  );
}
