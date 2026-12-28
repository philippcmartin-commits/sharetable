import { t } from '@sharetable/shared';
import { TextField } from '../parts/TextField.tsx';
import { Setting } from '../structure/settings/Setting.tsx';
import { TimeZonePicker } from '../structure/settings/TimeZonePicker.tsx';
import styles from './MovingIn.module.css';

export const ownTimeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;
/** What the new base is called, and its time zone if what moves in needs one. */
export function NewBase({ name, onName, error, zone }: { name: string; onName: (name: string) => void; error: string | null; zone?: { value: string; hint: string; onChange: (zone: string) => void } }) {
  return (
    <section className={styles['part']} aria-label={t('The new base')}>
      <h3>{t('The new base')}</h3>
      <div className={styles['narrow']}><TextField label={t('Name')} value={name} onChange={onName} maxLength={255} autoComplete="off" error={error} /></div>
      {zone && <Setting label={t('Time zone')} hint={zone.hint} plain><TimeZonePicker value={zone.value} onChange={(next) => { if (next !== null) zone.onChange(next); }} /></Setting>}
    </section>
  );
}
