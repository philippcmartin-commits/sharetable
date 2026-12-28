import { useRef } from 'react';
import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { Say } from '../../../parts/Say.tsx';
import type { ScriptStep } from '../../draft/scripts.ts';
import { useScope, useStepChange } from '../../editing.ts';
import { ValueField } from '../../values/ValueField.tsx';
import { NameInput } from './NameInput.tsx';
import { freeName, inputNameProblem, renamed } from './names.ts';
import type { Inputs as All } from './names.ts';
import { focusAfterRemoving, focusNewest } from './rows.ts';
import settings from '../Settings.module.css';
import styles from './Script.module.css';

/** Values from the automation that the script gets, each with a name. A value alone keeps its kind: a number stays a number, a list a list. */
export function Inputs({ step }: { step: ScriptStep }) {
  const section = useRef<HTMLElement>(null);
  const scope = useScope(step.id);
  const change = useStepChange(step);
  const inputs = step.inputs ?? {};
  const names = Object.keys(inputs);
  const put = (next: Record<string, Expression | null>, topic: string): void => { change({ inputs: next as All }, topic); };
  return (
    <section ref={section} className={settings['section']} aria-label={t('Inputs')}>
      <h3>{t('Inputs')}</h3>
      <p className={settings['note']}>{names[0] ? <Say text="In the script: {code}" code={<code className={styles['inline']}>input.config().{names[0]}</code>} />
        : t('Values from the start or from steps before that the script needs, for example which record.')}</p>
      {/* By place and not by name, or the field would be a new one after every letter. */}
      {names.map((name, index) => (
        <div key={index} role="group" aria-label={t('Input {name}', { name })} className={settings['write']}>
          <div className={styles['row']}>
            <NameInput label={t('Name of the input')} value={name} problemWith={(next) => inputNameProblem(next, names.toSpliced(index, 1))}
              onName={(next) => { put(renamed(inputs, name, next), `input-${index}`); }} />
            <IconButton icon="cross" label={t('Remove the input {name}', { name })} data-remove=""
              onClick={() => { put(Object.fromEntries(Object.entries(inputs).toSpliced(index, 1)), `remove-${Date.now()}`); focusAfterRemoving(section, index); }} />
          </div>
          <ValueField label={t('Value of {name}', { name })} scope={scope} target={{ takes: 'any' }} value={inputs[name]} placeholder={t('Text, or a value from the automation')}
            onChange={(value) => { put({ ...inputs, [name]: value }, `value-${index}`); }} />
        </div>
      ))}
      <Button look="quiet" icon="plus" data-add="" onClick={() => { put({ ...inputs, [freeName('input', names)]: null }, `add-${Date.now()}`); focusNewest(section); }}>{names.length === 0 ? t('Add an input') : t('Another input')}</Button>
    </section>
  );
}
