import { useState } from 'react';
import { t } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { FormError } from '../parts/FormError.tsx';
import { PASSWORD_HINT } from './NewAccount.tsx';
import styles from './PasswordSection.module.css';

export function PasswordSection({ onChanged }: { onChanged: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [removeAccess, setRemoveAccess] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (password !== again) {
      setTried(true);
      return;
    }
    setTried(false);
    await call('changePassword', { body: { password, removeAccess } });
    setPassword('');
    setAgain('');
    setRemoveAccess(false);
    say(t('Password changed.'));
    onChanged();
  });
  const mismatch = tried && password !== again;
  return (
    <section className={styles['section']} aria-labelledby="password-title">
      <h2 id="password-title">{t('Password')}</h2>
      <form className={styles['form']} onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={t('New password')} type="password" autoComplete="new-password" required hint={PASSWORD_HINT}
          value={password} onChange={(value) => { setPassword(value); setTried(false); }} error={errorAt('password')} />
        <TextField label={t('Repeat new password')} type="password" autoComplete="new-password" required
          value={again} onChange={(value) => { setAgain(value); setTried(false); }}
          error={mismatch ? t('The passwords do not match. Type the same password twice.') : null} />
        <div className={styles['access']}>
          <label className={styles['check']}>
            <input type="checkbox" checked={removeAccess} onChange={(event) => { setRemoveAccess(event.target.checked); }} />
            <span>{t('Also end everything else that has access: API tokens, known browsers, and links I made')}</span>
          </label>
          <p className={styles['hint']}>{t('Other devices are signed out.')}</p>
        </div>
        <FormError>{error}</FormError>
        <div className={styles['actions']}>
          <Button look="main" type="submit" busy={busy}>{t('Change password')}</Button>
        </div>
      </form>
    </section>
  );
}
