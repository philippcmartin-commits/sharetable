import { useRef } from 'react';
import { t } from '@sharetable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Say } from '../../../parts/Say.tsx';
import { Select } from '../../../parts/Select.tsx';
import type { ScriptStep } from '../../draft/scripts.ts';
import { useStepChange } from '../../editing.ts';
import { NameInput } from './NameInput.tsx';
import { freeName, outputNameProblem } from './names.ts';
import { OUTPUT_KINDS } from './outputKinds.ts';
import type { Output } from './outputKinds.ts';
import { focusAfterRemoving, focusNewest } from './rows.ts';
import settings from '../Settings.module.css';
import styles from './Script.module.css';

const MOST = 100;
/** What later steps can take from this one. */
export function Outputs({ step }: { step: ScriptStep }) {
  const section = useRef<HTMLElement>(null);
  const change = useStepChange(step);
  const outputs = step.outputs ?? [];
  const names = outputs.map(({ name }) => name);
  const put = (index: number, next: Partial<Output>, topic: string): void => { change({ outputs: outputs.map((one, at) => (at === index ? { ...one, ...next } : one)) }, `${topic} ${index}`); };
  return (
    <section ref={section} className={settings['section']} aria-label={t('Outputs')}>
      <h3>{t('Outputs')}</h3>
      <p className={settings['note']}>{names[0] ? <Say text="In the script: {code}. A value of another kind makes the step fail." code={<code className={styles['inline']}>output.set({JSON.stringify(names[0])}, …)</code>} />
        : t('What the steps after this one can use from it.')}</p>
      {outputs.map(({ name, type }, index) => (
        <div key={index} role="group" aria-label={t('Output {name}', { name })} className={styles['row']}>
          <NameInput label={t('Name of the output')} value={name} problemWith={(next) => outputNameProblem(next, names.toSpliced(index, 1))} onName={(next) => { put(index, { name: next }, 'output'); }} />
          <Select label={t('Kind of {name}', { name })} value={type} options={OUTPUT_KINDS} onChange={(next) => { put(index, { type: next }, 'kind'); }} />
          <IconButton icon="cross" label={t('Remove the output {name}', { name })} data-remove=""
            onClick={() => { change({ outputs: outputs.toSpliced(index, 1) }, `remove-${Date.now()}`); focusAfterRemoving(section, index); }} />
        </div>
      ))}
      <Button look="quiet" icon="plus" data-add="" disabled={outputs.length >= MOST}
        onClick={() => { change({ outputs: [...outputs, { name: freeName('output', names), type: 'string' }] }, `add-${Date.now()}`); focusNewest(section); }}>{outputs.length === 0 ? t('Add an output') : t('Another output')}</Button>
    </section>
  );
}
