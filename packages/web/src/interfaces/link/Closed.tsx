import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import styles from './LinkView.module.css';

/** Whatever the reason is, it reads the same, and there is always a place for a password: otherwise strangers would learn which links exist. */
export function Closed({ onEnter }: { onEnter: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const { busy, submit, error } = useSubmit(async () => { if (password) await onEnter(password); });
  return (
    <div className={styles['closed']}>
      <h1>{t('This link isn\'t open')}</h1>
      <p>{t('It has ended or was switched off, or it needs a password. If you got one with the link, enter it here. Otherwise ask whoever gave you the link.')}</p>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <TextField label={t('Password')} type="password" autoComplete="off" maxLength={200} value={password} onChange={setPassword} />
        <FormError>{error}</FormError>
        <Button look="main" type="submit" busy={busy} disabled={!password}>{t('Open|verb')}</Button>
      </form>
    </div>
  );
}
