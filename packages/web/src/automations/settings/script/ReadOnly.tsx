import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { ScriptStep } from '../../draft/scripts.ts';
import { useScope } from '../../editing.ts';
import { pillName, pillText } from '../../values/pillNames.ts';
import { kindName } from './outputKinds.ts';
import settings from '../Settings.module.css';
import styles from './Script.module.css';

const REASONS = {
  right: t('That needs the right "Scripts", and whoever manages the access to this base can give it to you.'),
  secret: t('It uses a secret that isn\'t shared with you, and whoever changes or tests a script could send its secrets anywhere. Whoever made the secret can share it with you.'),
};
/** For people who build automations but may not write scripts, or not this one. They see what is there. */
export function ReadOnly({ step, why, children }: { step: ScriptStep; why: keyof typeof REASONS; /** The code. */ children: ReactNode }) {
  const scope = useScope(step.id);
  const inputs = Object.entries(step.inputs ?? {}).map(([name, value]) => ({ name, text: value ? pillText(pillName(value, scope)) : t('nothing yet') }));
  const outputs = (step.outputs ?? []).map(({ name, type }) => ({ name, text: kindName(type) }));
  return (
    <>
      <p className={settings['notice']}>{t('You can read this script but not change it.')} {REASONS[why]}</p>
      <Part title={t('Inputs')} none={t('It gets no values from the automation.')} rows={inputs} />
      <Part title={t('Secrets')} none={t('It uses no secrets.')} rows={(step.secretNames ?? []).map((name) => ({ name, text: '' }))} />
      {children}
      <Part title={t('Outputs')} none={t('It gives nothing to later steps.')} rows={outputs} />
    </>
  );
}
const Part = ({ title, none, rows }: { title: string; none: string; rows: readonly { name: string; text: string }[] }) => (
  <section className={settings['section']} aria-label={title}>
    <h3>{title}</h3>
    {rows.length === 0 ? <p className={settings['note']}>{none}</p>
      : <ul className={styles['read']}>{rows.map(({ name, text }, index) => <li key={index}><span className={styles['code-name']}>{name}</span>{text && <span>{text}</span>}</li>)}</ul>}
  </section>
);
