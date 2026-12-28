import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, NotificationLevel } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { BASE_LEVELS } from '../account/NotificationsChoices.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import styles from './BaseLevel.module.css';

/** What this person hears of one base. */
export default function BaseLevel({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const params = { baseId: base.id };
  const loaded = useLoad(base.id, async () => {
    const [own, general] = await Promise.all([call('readBaseNotifications', { params }), call('readNotificationSettings')]);
    return { level: own.level, general: general.general };
  });
  const [chosen, setChosen] = useState<NotificationLevel | null>();
  const level = chosen === undefined ? loaded.data?.level : chosen;
  const { busy, submit, error } = useSubmit(async () => { if (chosen !== undefined) await call('setBaseNotifications', { params, body: { level: chosen } }); onClose(); });
  const general = BASE_LEVELS.find(([one]) => one === loaded.data?.general)?.[1];
  const choices: readonly (readonly [NotificationLevel | null, string, string?])[] = [[null, t('As in your account'), general ?? ''], ...BASE_LEVELS];
  return (
    <Dialog title={t('Notifications from "{base}"', { base: base.name })} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button>
      <Button look="main" type="submit" busy={busy} disabled={!loaded.data}>{t('Save')}</Button></>}>
      {loaded.state === 'loading' && <Loading />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.data && (
        <fieldset className={styles['choices']}>
          <legend>{t('Tell me about')}</legend>
          {choices.map(([value, label, hint]) => (
            <label key={label}><input type="radio" name="level" checked={level === value} onChange={() => { setChosen(value); }} /><span>{label}{hint && <small>{hint}</small>}</span></label>
          ))}
        </fieldset>
      )}
      <p className={styles['note']}>{t('A single record can still be muted or followed, in its comments.')}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
