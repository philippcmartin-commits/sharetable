import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BackupsAnswer } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Say } from '../parts/Say.tsx';
import { Sure } from '../parts/Sure.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { leftOutText, passwordProblem } from './backupTexts.ts';
import styles from './Backups.module.css';

/** The password is stored nowhere, so nothing here can show it again. */
export function BackupPassword({ now: { hasPassword, leftOut }, onChange }: { now: BackupsAnswer; onChange: (password: string | null) => Promise<void> }) {
  const [asking, setAsking] = useState<'new' | 'off' | null>(null);
  const close = (): void => { setAsking(null); };
  const missing = leftOutText(leftOut);
  return (
    <section className={styles['group']} aria-label={t('Password')}>
      <h3>{t('Password')}</h3>
      <p>{hasPassword ? t('New backups are encrypted. They open only with the password.') : t('Backups are not encrypted. Whoever gets at the folder can read everything.')}</p>
      {missing && <p>{missing}</p>}
      <div className={styles['actions']}>
        <Button onClick={() => { setAsking('new'); }}>{hasPassword ? t('Change the password') : t('Set a password')}</Button>
        {hasPassword && <Button onClick={() => { setAsking('off'); }}>{t('Stop encrypting')}</Button>}
      </div>
      {asking === 'new' && <NewPassword isFirst={!hasPassword} onSave={onChange} onClose={close} />}
      {asking === 'off' && (
        <Sure title={t('Stop encrypting backups?')} button={t('Stop encrypting')} text={t('Whoever gets at a new backup can then read everything in it. Older ones still need the password from their time.')}
          onYes={async () => { await onChange(null); say(t('New backups are not encrypted.')); }} onClose={close} />
      )}
    </section>
  );
}

function NewPassword({ isFirst, onSave, onClose }: { isFirst: boolean; onSave: (password: string) => Promise<void>; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const { busy, submit, error, errorAt } = useSubmit(async () => { await onSave(password); say(t('Saved. The next backup uses this password.')); onClose(); });
  const send = (): void => { const problem = passwordProblem(password, again); setWrong(problem); if (!problem) submit(); };
  return (
    <Dialog title={isFirst ? t('Password for backups') : t('New password for backups')} onClose={onClose} onSubmit={send}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <p><Say text="Write it down and keep it somewhere else. <b>Without it nobody can open the backups</b>, not even who runs the server." b={(words) => <strong>{words}</strong>} /></p>
      {!isFirst && <p>{t('Backups from before still open with the password from before.')}</p>}
      <TextField label={t('Password')} type="password" value={password} onChange={setPassword} autoComplete="new-password" required hint={t('At least 12 characters. A few words in a row are good.')} error={errorAt('password')} />
      <TextField label={t('The same again')} type="password" value={again} onChange={setAgain} autoComplete="new-password" required error={wrong} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
