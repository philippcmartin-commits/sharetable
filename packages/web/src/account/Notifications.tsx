import { useId, useState } from 'react';
import { t } from '@sharetable/shared';
import type { EmailChoice, GeneralLevel, Id, NotificationLevel, NotificationSettings } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import {
  BASE_LEVEL_OPTIONS, EMAIL_CHOICES, EMAIL_HELP, GENERAL_LEVELS, timeZoneOptions, withBaseLevel,
} from './NotificationsChoices.ts';
import styles from './Notifications.module.css';

interface Loaded {
  settings: NotificationSettings;
  baseNames: ReadonlyMap<Id<'base'>, string>;
}

type SettingsBody = { general?: GeneralLevel; email?: EmailChoice; timeZone?: string | null };

/** Own notification levels, the levels of single bases and the choice for emails. */
export function Notifications() {
  const loaded = useLoad<Loaded>('own-notifications', async () => {
    const [settings, workspaces] = await Promise.all([call('readNotificationSettings'), call('listWorkspaces')]);
    const baseNames = new Map<Id<'base'>, string>();
    for (const workspace of workspaces.workspaces) {
      for (const base of workspace.bases) baseNames.set(base.id, base.name);
    }
    return { settings, baseNames };
  });
  return (
    <section className={styles['section']} aria-labelledby="notifications-title">
      <h2 id="notifications-title">{t('Notifications')}</h2>
      {loaded.state === 'loading' && <Loading what={t('Loading notifications')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && <Choices initial={loaded.data.settings} baseNames={loaded.data.baseNames} />}
    </section>
  );
}

function Choices({ initial, baseNames }: { initial: NotificationSettings; baseNames: ReadonlyMap<Id<'base'>, string> }) {
  const [settings, setSettings] = useState(initial);
  const generalName = useId();
  const emailName = useId();
  const save = (body: SettingsBody, next: NotificationSettings): void => {
    const before = settings;
    setSettings(next);
    call('updateNotificationSettings', { body }).catch((error: unknown) => {
      setSettings(before);
      say(messageOf(error), { bad: true });
    });
  };
  const changeGeneral = (general: GeneralLevel): void => {
    if (general === settings.general) return;
    save({ general }, { ...settings, general });
  };
  const changeEmail = (email: EmailChoice): void => {
    if (email === settings.email) return;
    save({ email }, { ...settings, email });
  };
  const changeZone = (value: string): void => {
    const timeZone = value === '' ? null : value;
    if (timeZone === settings.timeZone) return;
    save({ timeZone }, { ...settings, timeZone });
  };
  const changeBase = (baseId: Id<'base'>, value: string): void => {
    const level = value === '' ? null : (value as NotificationLevel);
    const before = settings;
    setSettings(withBaseLevel(settings, baseId, level));
    call('setBaseNotifications', { params: { baseId }, body: { level } }).catch((error: unknown) => {
      setSettings(before);
      say(messageOf(error), { bad: true });
    });
  };
  return (
    <div className={styles['choices']}>
      <fieldset className={styles['group']}>
        <legend>{t('Tell me about')}</legend>
        {GENERAL_LEVELS.map(([value, label]) => (
          <label key={value} className={styles['option']}>
            <input type="radio" name={generalName} value={value} checked={settings.general === value}
              onChange={() => { changeGeneral(value); }} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className={styles['group']}>
        <legend>{t('Bases')}</legend>
        {settings.bases.length === 0 && (
          <p className={styles['note']}>{t('A level for a base can be set in the menu of the base.')}</p>
        )}
        {settings.bases.map(({ baseId, level }) => {
          const name = baseNames.get(baseId) ?? t('A base');
          return (
            <div key={baseId} className={styles['base']}>
              <span className={styles['baseName']}>{name}</span>
              <Select<string> label={t('Level for {name}', { name })} value={level} options={BASE_LEVEL_OPTIONS}
                onChange={(value) => { changeBase(baseId, value); }} />
            </div>
          );
        })}
      </fieldset>
      <fieldset className={styles['group']}>
        <legend>{t('Emails')}</legend>
        {EMAIL_CHOICES.map(([value, label]) => {
          const help = EMAIL_HELP[value];
          return (
            <label key={value} className={styles['option']}>
              <input type="radio" name={emailName} value={value} checked={settings.email === value}
                onChange={() => { changeEmail(value); }} />
              <span className={styles['text']}>{label}{help && <span className={styles['hint']}>{help}</span>}</span>
            </label>
          );
        })}
        {settings.email === 'daily' && (
          <div className={styles['zone']}>
            <span className={styles['label']}>{t('Time zone')}</span>
            <Select<string> label={t('Time zone')} value={settings.timeZone ?? ''} options={timeZoneOptions(settings.timeZone)}
              onChange={changeZone} />
          </div>
        )}
        {!settings.emailPossible && (
          <p className={styles['note']}>{t('Emails are off until an admin enters a mail server.')}</p>
        )}
      </fieldset>
    </div>
  );
}
