import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { locale, t } from '@sharetable/shared';
import type { Settings } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Labelled } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { ImportServers } from './ImportServers.tsx';
import { settingChanges } from './settingChanges.ts';
import type { SettingDrafts } from './settingChanges.ts';
import { SETTING_GROUPS, SETTING_TEXTS } from './settingTexts.ts';
import type { SettingText } from './settingTexts.ts';
import styles from './Settings.module.css';

const number = new Intl.NumberFormat(locale());

/** The settings of the installation, in groups. Only what changed is sent. */
export function Settings() {
  const loaded = useLoad<Settings>('admin-settings', () => call('readSettings'));
  const [saved, setSaved] = useState<Settings | null>(null);
  const data = saved ?? loaded.data;
  const [drafts, setDrafts] = useState<SettingDrafts>({});
  /** After somebody tried to save, what is wrong shows at its field until it is right. */
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const changes = data ? settingChanges(drafts, data) : null;
  const { busy, submit, error } = useSubmit(async () => {
    if (!changes) return;
    if (Object.keys(changes.wrong).length > 0) {
      flushSync(() => { setTried(true); });
      form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
      return;
    }
    if (!changes.isAny) return;
    setSaved(await call('updateSettings', { body: changes.body }));
    setDrafts({});
    setTried(false);
    say(t('Settings saved.'));
  });
  if (!data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  return (
    <section className={styles['section']} aria-label={t('Settings')}>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <header>
          <h2>{t('Settings')}</h2>
          <Button look="main" type="submit" busy={busy} disabled={!changes?.isAny}>{t('Save')}</Button>
        </header>
        <FormError>{error}</FormError>
        {SETTING_GROUPS.map((group) => (
          <section key={group.title} className={styles['group']} aria-label={group.title}>
            <h3>{group.title}</h3>
            {group.keys.map((key) => (
              <Field key={key} setting={SETTING_TEXTS[key]} error={tried ? changes?.wrong[key] : undefined} draft={drafts[key] ?? String(data[key])}
                onChange={(value) => { setDrafts((before) => ({ ...before, [key]: value })); }} />
            ))}
          </section>
        ))}
      </form>
      <ImportServers />
    </section>
  );
}

function Field({ setting, draft, error, onChange }: { setting: SettingText; draft: string; error: string | undefined; onChange: (value: string) => void }) {
  const differs = draft !== String(setting.default);
  if (setting.kind === 'bool') {
    const on = draft === 'true';
    return (
      <Labelled label={setting.label} hint={differs ? `${setting.text} ${setting.default ? t('Default: on.') : t('Default: off.')}` : setting.text}>
        {({ id, 'aria-describedby': describedBy }) => (
          <label className={styles['check']}>
            <input id={id} aria-describedby={describedBy} type="checkbox" checked={on}
              onChange={(event) => { onChange(event.target.checked ? 'true' : 'false'); }} />
            {on ? t('On') : t('Off')}
          </label>
        )}
      </Labelled>
    );
  }
  return (
    <Labelled label={setting.label} hint={setting.text} error={error}>
      {(ids) => (
        <div className={styles['number']}>
          <input {...ids} className={styles['input']} type="number" min={setting.min} max={setting.max}
            value={draft} onChange={(event) => { onChange(event.target.value); }} />
          {setting.unit && <span>{setting.unit}</span>}
          {differs && <span className={styles['small']}>{t('Default: {value}', { value: number.format(setting.default) })}</span>}
        </div>
      )}
    </Labelled>
  );
}
