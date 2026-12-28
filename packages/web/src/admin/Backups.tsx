import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BackupsAnswer, BackupsInput } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { warningPlace, warningText } from '../inbox/warnings.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { Select } from '../parts/Select.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { BackupFolders } from './BackupFolders.tsx';
import { BackupNow } from './BackupNow.tsx';
import { BackupPassword } from './BackupPassword.tsx';
import { BackupPause } from './BackupPause.tsx';
import { hourText, keepOf } from './backupTexts.ts';
import { useBackups } from './useBackups.ts';
import styles from './Backups.module.css';

const HOURS = Array.from({ length: 24 }, (_, hour) => [String(hour), hourText(hour)] as const);

/** Copies of everything: where, how they went, and with which password. */
export function Backups() {
  const loaded = useLoad<BackupsAnswer>('admin-backups', () => call('readBackups'));
  if (loaded.state === 'loading') return <Loading what={t('Loading the backups')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return <Page first={loaded.data} />;
}

function Page({ first }: { first: BackupsAnswer }) {
  const { now, show, change } = useBackups(first);
  const { folders, warnings, restored } = now;
  return (
    <section className={styles['section']} aria-label={t('Backups')}>
      <h2>{t('Backups')}</h2>
      <p className={styles['small']}>{t('Every day ShareTable copies everything into the folders below and checks that each copy can be read: bases, files, people and settings.')}</p>
      {restored && <BackupPause restored={restored} onEnd={() => show(call('endRestorePause'))} />}
      {warnings.length > 0 && (
        <ul className={styles['warnings']} aria-label={t('Warnings')}>
          {warnings.map((warning) => <li key={`${warning.kind}${warning.path ?? ''}`}><strong>{warningText(warning)}</strong><span>{warningPlace(warning)}</span></li>)}
        </ul>
      )}
      <BackupFolders folders={folders} onChange={(paths) => change({ folders: paths })} />
      {folders.length > 0 && !restored && <BackupNow now={now} show={show} />}
      <BackupPassword now={now} onChange={(password) => change({ password })} />
      <Times key={`${now.hour} ${now.keep}`} now={now} onSave={change} />
      <section className={styles['group']} aria-label={t('Bringing one back')}>
        <h3>{t('Bringing one back')}</h3>
        <p>
          <Say text='This is done at the computer that ShareTable runs on, with the command {command} and the folder. The guide "Installing" shows how. Try it once on another computer, so that you know it works.'
            command={<code>restore --from</code>} />
        </p>
      </section>
    </section>
  );
}
function Times({ now, onSave }: { now: BackupsAnswer; onSave: (body: BackupsInput) => Promise<void> }) {
  const [form, setForm] = useState({ hour: String(now.hour), keep: String(now.keep) });
  const keep = keepOf(form.keep);
  const { busy, submit, error, errorAt } = useSubmit(async () => { if (keep !== null) { await onSave({ hour: Number(form.hour), keep }); say(t('Saved.')); } });
  const isChanged = Number(form.hour) !== now.hour || keep !== now.keep;
  return (
    <form className={styles['group']} aria-label={t('When')} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <h3>{t('When')}</h3>
      <div className={styles['row']}>
        <div className={styles['field']}><span className={styles['label']}>{t('Every day at')}</span><Select label={t('Every day at')} value={form.hour} options={HOURS} onChange={(hour) => { setForm({ ...form, hour }); }} /></div>
        <TextField label={t('Days to keep')} type="number" min={2} max={365} value={form.keep} onChange={(days) => { setForm({ ...form, keep: days }); }} error={errorAt('keep') ?? (keep === null ? t('A number from 2 to 365.') : null)} />
      </div>
      <p className={styles['small']}>{t('By the clock of the server. If the computer is off at that time, the backup is made when it is on again.')}</p>
      <FormError>{error}</FormError>
      <div><Button type="submit" busy={busy} disabled={!isChanged || keep === null}>{t('Save')}</Button></div>
    </form>
  );
}
