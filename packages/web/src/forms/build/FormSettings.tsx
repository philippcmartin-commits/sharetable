import { t } from '@toastable/shared';
import type { BaseDescription, FormConfig } from '@toastable/shared';
import { LookEditor } from '../../looks/LookEditor.tsx';
import { LookSample } from '../../looks/LookSample.tsx';
import type { LookPlace } from '../../looks/PictureField.tsx';
import { Say } from '../../parts/Say.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { Check } from '../../structure/settings/Setting.tsx';
import styles from './Settings.module.css';

/** Everything about the form as a whole. */
export function FormSettings({ base, place, config, example, onChange }: {
  base: BaseDescription; place: LookPlace; config: FormConfig; /** A name of a field, to show how the address fills in. */ example: string;
  onChange: (changes: Partial<FormConfig>) => void;
}) {
  const long = (label: string, key: 'intro' | 'thanks', hint: string) => (
    <Labelled label={label} hint={hint}>{(ids) => <textarea {...ids} className={styles['text']} rows={4} maxLength={5000} value={config[key]} onChange={({ target }) => { onChange({ [key]: target.value }); }} />}</Labelled>
  );
  return (
    <section className={styles['settings']} aria-label={t('Settings of the form')}>
      <h2>{t('The form')}</h2>
      <TextField label={t('Title')} value={config.title} maxLength={255} autoComplete="off" onChange={(title) => { onChange({ title }); }} />
      {long(t('Text above the questions'), 'intro', t('**bold**, *italic*, lists with - and links like [text](https://example.com) work.'))}
      <TextField label={t('Button')} value={config.sendLabel} placeholder={t('Send')} maxLength={60} autoComplete="off" onChange={(sendLabel) => { onChange({ sendLabel }); }} />
      {long(t('Text after sending'), 'thanks', t('Without one it says thank you.'))}
      <Check checked={config.again} onChange={(again) => { onChange({ again }); }}>{t('Offer another empty form after sending')}</Check>
      <Check checked={config.mayPrefill} onChange={(mayPrefill) => { onChange({ mayPrefill }); }}
        hint={<Say text="For example {address} at the end of the address, before the “#”. Whoever has the form then learns the names of its fields." address={<code>?{encodeURIComponent(example)}=text</code>} />}>
        {t('The address can bring answers')}
      </Check>
      <div className={styles['part']}>
        <h3>{t('Look|noun')}</h3>
        <p>{t('What you choose is shown beside at once. A link shows it once the form is published there again.')}</p>
        <LookEditor kind="form" baseId={base.id} place={place} look={config.look ?? {}} ofBase={base.look} onChange={(look) => { onChange({ look }); }} />
        <LookSample kind="form" baseId={base.id} look={config.look ?? {}} name={config.title} />
      </div>
    </section>
  );
}
