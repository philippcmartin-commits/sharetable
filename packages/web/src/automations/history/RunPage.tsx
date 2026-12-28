import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, RunView } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { tell } from '../../parts/Toasts.tsx';
import { goTo } from '../../state/place.ts';
import type { Place } from '../../state/place.ts';
import { findStep } from '../draft/tree.ts';
import { goToStep } from '../shownStep.ts';
import { stepName } from '../steps/placeNames.ts';
import { isOver } from '../testing/results.ts';
import { AgainDialog } from './AgainDialog.tsx';
import { LookingContext, useLooking, useLookingAt } from './looking.ts';
import { RunSteps } from './RunSteps.tsx';
import { failureIn, hasHalfScript, roundsTo, treeOf } from './runTree.ts';
import { RUN_WORDS, durationText, explained, momentText, signsOf } from './runWords.ts';
import { StartedBy } from './StartedBy.tsx';
import { Status } from './Status.tsx';
import { useRun } from './useRun.ts';
import styles from './RunPage.module.css';

/** One run with everything about it. */
export function RunPage({ base, runId, place, back }: { base: BaseDescription; runId: Id<'run'>; place: (run: Id<'run'>) => Place; back: ReactNode }) {
  const { run, error, reload } = useRun(base.id, runId);
  if (!run) return <div className={styles['page']}>{back}{error ? <Failed error={error} onRetry={reload} /> : <Loading what={t('Loading the run')} />}</div>;
  return <OneRun base={base} run={run} back={back} reload={reload} onAgain={(next) => { goTo(place(next)); }} />;
}
function OneRun({ base, run, back, reload, onAgain }: { base: BaseDescription; run: RunView; back: ReactNode; reload: () => void; onAgain: (next: Id<'run'>) => void }) {
  const looking = useLookingAt(base, run);
  const [isAsking, setAsking] = useState(false);
  const [isStopping, setStopping] = useState(false);
  const isGoing = !isOver(run.status);
  const words = RUN_WORDS[run.status];
  const time = durationText(run);
  const why = explained(run);
  const stop = async (): Promise<void> => { setStopping(true); try { await call('stopRun', { params: { baseId: base.id, runId: run.id } }); } finally { setStopping(false); reload(); } };
  return (
    <LookingContext value={looking}>
      <article className={styles['page']} aria-label={t('Run of {name}', { name: run.automationName })}>
        {back}
        <header>
          <h2>{run.automationName}</h2>
          <div className={styles['actions']}>
            <Button icon="pencil" onClick={() => { goToStep(base.id, run.automationId, failureIn(run.steps)?.stepId ?? null); }}>{t('Open the automation')}</Button>
            {isGoing && <Button icon="cross" busy={isStopping} onClick={() => { tell(stop()); }}>{t('Stop')}</Button>}
            {!isGoing && !run.isTest && <Button look="main" icon="repeat" onClick={() => { setAsking(true); }}>{t('Run again')}</Button>}
          </div>
          <p role="status" className={styles['facts']}>
            <Status words={words} /><span>{momentText(run.startedAt ?? run.queuedAt, Date.now())}</span>{time && <span>{t('took {time}', { time })}</span>}{signsOf(run).map((sign) => <span key={sign}>{sign}</span>)}
          </p>
          {why && <p className={styles['note']}>{why}</p>}
        </header>
        <Wrong />
        <StartedBy />
        <section aria-label={t('Steps')} className={styles['steps']}>
          <h3>{t('Steps')}</h3>
          {run.definition.steps.length === 0 ? <p className={styles['note']}>{t('The automation had no steps.')}</p> : <RunSteps steps={run.definition.steps} prefix="" label={t('Steps')} />}
        </section>
      </article>
      {isAsking && <AgainDialog base={base} run={run} onStarted={onAgain} onClose={() => { setAsking(false); }} />}
    </LookingContext>
  );
}
/** Why it didn't reach its end, and the way to the step where that was. */
function Wrong() {
  const { run, numbers, showEntry, setOpen } = useLooking();
  if (!run.error) return null;
  const failed = failureIn(run.steps);
  const step = failed && findStep(run.definition, failed.stepId)?.step;
  const entry = failed && roundsTo(failed.path).at(-1);
  const show = (path: string): void => {
    for (const { group, index } of roundsTo(path)) showEntry(group, index);
    setOpen(path, true);
    // It is drawn only now, if it was in another entry.
    requestAnimationFrame(() => { const place = document.querySelector<HTMLElement>(`[data-step="${path}"]`); place?.focus({ preventScroll: true }); place?.scrollIntoView({ block: 'center' }); });
  };
  return (
    <div role="alert" className={styles['wrong']}>
      {failed && step && <p><strong>{entry ? t('Step {number}, entry {entry}', { number: stepName(step, numbers), entry: entry.index + 1 }) : t('Step {number}', { number: stepName(step, numbers) })}</strong></p>}
      <p>{failed?.error ?? run.error}{hasHalfScript(run) && ` ${t('Part of the script may have happened, so check the records before you run it again.')}`}</p>
      {failed && step && <Button onClick={() => { show(failed.path); }}>{t('Show the step')}</Button>}
    </div>
  );
}
