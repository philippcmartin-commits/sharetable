import { useEffect, useRef } from 'react';
import { t, tCount } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { Button } from '../../parts/Button.tsx';
import { refusedKind } from '../draft/guarded.ts';
import { findStep } from '../draft/tree.ts';
import { useEditing, useScope } from '../editing.ts';
import { problemWords } from '../settings/problemWords.ts';
import { stepName } from '../steps/placeNames.ts';
import styles from './Head.module.css';

/** Somebody else has saved this draft in the meantime. Nothing is saved until it is clear which one counts. */
export function Conflict() {
  const { open, draft, state: { conflict, saving, error } } = useEditing();
  if (conflict) {
    return (
      <div role="alert" className={styles['conflict']}>
        <p><strong>{conflict.changedBy ? t('{name} has changed this automation in the meantime.', { name: conflict.changedBy.name }) : t('Somebody else has changed this automation in the meantime.')}</strong>
          {' '}{t('Yours isn\'t saved yet. If you take theirs, "Undo" brings yours back.')}</p>
        <Button onClick={() => { open.takeTheirs(); }}>{t('Take their version')}</Button><Button onClick={() => { open.keepMine(); }}>{t('Keep mine')}</Button>
      </div>
    );
  }
  if (saving !== 'failed') return null;
  return (
    <div role="alert" className={styles['conflict']}>
      <p>{t('Your last changes aren\'t saved: {error}', { error: messageOf(error) })}</p>
      <Button onClick={() => { void open.flush(); }}>{t('Try again')}</Button>
      {refusedKind(error, draft) !== null && <Button onClick={() => { void open.leaveOut(); }}>{t('Save the rest without it')}</Button>}
    </div>
  );
}
/** Everything that is still missing, each a way to where it is. `asked`: grows when somebody tried to publish, and the list opens. */
export function Missing({ asked }: { asked: number }) {
  const { state: { view }, draft, choose } = useEditing();
  const { numbers } = useScope(null);
  const list = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (asked > 0 && list.current) { list.current.open = true; list.current.querySelector('button')?.focus(); } }, [asked]);
  const { problems } = view;
  if (problems.length === 0) return null;
  return (
    <details ref={list} className={styles['missing']}>
      <summary>{tCount(problems.length, 'One thing is missing before it can be published', '{count} things are missing before it can be published')}</summary>
      {asked > 0 && <p role="alert">{t('It wasn\'t published. Choose a line to go to the place.')}</p>}
      <ul>
        {problems.map((problem, index) => {
          const step = problem.stepId ? findStep(draft, problem.stepId)?.step ?? null : null;
          return <li key={index}><button type="button" onClick={() => { choose(problem.stepId ?? 'trigger'); }}><b>{step ? stepName(step, numbers) :
            problem.stepId ? t('A step') : t('Start')}</b> {problemWords(problem, step)}</button></li>;
        })}
      </ul>
    </details>
  );
}
