import { useState } from 'react';
import type { ComponentType } from 'react';
import { t } from '@sharetable/shared';
import type { DraftStep, DraftTrigger } from '@sharetable/shared';
import { IconButton } from '../../parts/Button.tsx';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { findStep } from '../draft/tree.ts';
import { newTrigger } from '../draft/newTrigger.ts';
import { problemsAt, useEditing, useScope, useStepChange } from '../editing.ts';
import { OFFERED_TRIGGERS, STEP_WORDS, TRIGGER_WORDS } from '../steps/stepWords.ts';
import { useStepMenu } from '../steps/useStepMenu.ts';
import { ResultView } from '../testing/ResultView.tsx';
import { problemWords } from './problemWords.ts';
import { STEP_FORMS } from './stepForms.tsx';
import { TRIGGER_FORMS } from './triggerForms.tsx';
import styles from './Settings.module.css';

/** The settings of what is chosen in the middle. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { draft, chosen } = useEditing();
  if (chosen === 'trigger') return <TriggerSettings onClose={onClose} />;
  const step = chosen === null ? null : findStep(draft, chosen)?.step;
  // Another step is another form, so nothing half-written goes from one to the other.
  return step ? <StepSettings key={step.id} step={step} onClose={onClose} /> : null;
}
function Missing({ step }: { step: DraftStep | null }) {
  const { state } = useEditing();
  const words = [...new Set(problemsAt(state, step?.id ?? null).map((problem) => problemWords(problem, step)))];
  return words.length === 0 ? null : <div role="status" className={styles['missing']}><strong>{t('Still missing')}</strong><ul>{words.map((text) => <li key={text}>{text}</li>)}</ul></div>;
}
function StepSettings({ step, onClose }: { step: DraftStep; onClose: () => void }) {
  const change = useStepChange(step);
  const number = useScope(step.id).numbers.get(step.id) ?? '';
  const menu = useStepMenu();
  const words = STEP_WORDS[step.type];
  const Form = STEP_FORMS[step.type] as ComponentType<{ step: DraftStep }>;
  return (
    <div className={styles['panel']}>
      <header className={styles['head']}>
        <Icon name={words.icon} /><div><h2>{number}. {words.name}</h2><p>{words.help}</p></div>
        <MenuButton label={t('More about this step')} items={menu.itemsFor(step)} /><IconButton icon="cross" label={t('Close the settings')} onClick={onClose} />
      </header>
      <Missing step={step} />
      <TextField label={t('Note')} value={step.description ?? ''} maxLength={2000} autoComplete="off" placeholder={t('What this step is for')} onChange={(description) => { change({ description }, 'note'); }} />
      <Form step={step} />
      <ResultView step={step} />
    </div>
  );
}
function TriggerSettings({ onClose }: { onClose: () => void }) {
  const { draft: { trigger }, open, base } = useEditing();
  const [isChoosing, setChoosing] = useState(trigger.type === null);
  const put = (next: DraftTrigger, topic: string | null): void => { open.change((draft) => ({ ...draft, trigger: next }), t('the change of the start'), topic && `trigger-${topic}`); };
  const Form = trigger.type === null ? null : TRIGGER_FORMS[trigger.type] as ComponentType<{ trigger: DraftTrigger; onChange: (next: object, topic: string) => void }>;
  return (
    <div className={styles['panel']}>
      <header className={styles['head']}>
        <Icon name={trigger.type ? TRIGGER_WORDS[trigger.type].icon : 'bolt'} /><div><h2>{trigger.type && !isChoosing ? TRIGGER_WORDS[trigger.type].name : t('What starts it')}</h2>{trigger.type
          && !isChoosing && <p>{TRIGGER_WORDS[trigger.type].help}</p>}</div>
        <IconButton icon="cross" label={t('Close the settings')} onClick={onClose} />
      </header>
      {isChoosing || !Form ? (
        <div role="group" aria-label={t('What starts it')} className={styles['choices']}>
          {OFFERED_TRIGGERS.map((type) => (
            <button key={type} type="button" aria-pressed={type === trigger.type} onClick={() => { put(newTrigger(type, trigger, Date.now(), base.timeZone), null); setChoosing(false); }}>
              <Icon name={TRIGGER_WORDS[type].icon} /><span><strong>{TRIGGER_WORDS[type].name}</strong><small>{TRIGGER_WORDS[type].help}</small></span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div><Button icon="bolt" onClick={() => { setChoosing(true); }}>{t('Start in another way')}</Button></div>
          <Missing step={null} />
          <Form trigger={trigger} onChange={(next, topic) => { put({ ...trigger, ...next } as DraftTrigger, topic); }} />
        </>
      )}
    </div>
  );
}
