import { useId } from 'react';
import { t } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { blankAnswer, labelOf } from './answers.ts';
import { QuestionInput } from './QuestionInput.tsx';
import type { InputProps } from './QuestionInput.tsx';
import styles from './Question.module.css';

/** One question with its name, help and what is wrong with the answer. */
export function Question({ problem, ...input }: Omit<InputProps, 'ids'> & { problem: string | undefined }) {
  const id = useId();
  const { question } = input;
  const { as } = input.answer ?? blankAnswer(question);
  // Several controls, or one that brings its own name.
  const isGroup = as === 'chosen' || as === 'stars' || as === 'files' || question.field.type === 'dateTime';
  const about = [question.help && `${id}-help`, problem && `${id}-problem`].filter(Boolean).join(' ') || undefined;
  const label = <>{labelOf(question)}{question.required && <span className={styles['needed']}>{t('required')}</span>}</>;
  const control = <QuestionInput {...input} ids={{ id, 'aria-describedby': about, 'aria-invalid': problem ? true : undefined }} />;
  const help = question.help && <p id={`${id}-help`} className={styles['help']}>{question.help}</p>;
  return (
    <div data-question={question.fieldId} className={names(styles['question'], problem && styles['wrong'])} {...(isGroup ? { role: 'group', 'aria-labelledby': `${id}-label`, 'aria-describedby': about } : {})}>
      {as === 'tick' ? <><label htmlFor={id} className={styles['tick']}>{control}<span className={styles['label']}>{label}</span></label>{help}</>
        : <>{isGroup ? <p id={`${id}-label`} className={styles['label']}>{label}</p> : <label htmlFor={id} className={styles['label']}>{label}</label>}{help}{control}</>}
      {problem && <p id={`${id}-problem`} className={styles['problem']}>{problem}</p>}
    </div>
  );
}
