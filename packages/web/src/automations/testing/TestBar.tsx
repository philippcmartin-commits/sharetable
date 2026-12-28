import { t } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { Button } from '../../parts/Button.tsx';
import { tell } from '../../parts/Toasts.tsx';
import { useStore } from '../../state/store.ts';
import { useEditing } from '../editing.ts';
import { failureIn } from '../history/runTree.ts';
import type { TestRun } from './TestRun.ts';
import styles from './Testing.module.css';

/** How the last test went, above the steps. The details stand at each step. */
export function TestBar({ test }: { test: TestRun }) {
  const { stage, run, error, onlyStep } = useStore(test.state);
  const { choose, ask } = useEditing();
  if (stage === 'none') return null;
  const failed = failureIn(run?.steps ?? [])?.stepId;
  const what = onlyStep === null ? t('The test') : t('The test of one step');
  const isBad = stage === 'over' && (error !== null || run?.status !== 'succeeded');
  return (
    <div role="status" className={styles['bar']} data-status={stage !== 'over' ? 'running' : isBad ? 'failed' : 'succeeded'}>
      <p>{stage !== 'over' ? t('{test} is running…', { test: what }) : error !== null ? t('{test} could not run: {error}', { test: what, error: messageOf(error) })
        : isBad ? `${t('{test} failed.', { test: what })} ${run?.error ?? ''}` : t('{test} worked. The results stand at the steps.', { test: what })}</p>
      {stage === 'running' && <Button look="quiet" onClick={() => { tell(test.stop()); }}>{t('Stop')}</Button>}
      {stage === 'over' && failed && <Button look="quiet" onClick={() => { choose(failed); }}>{t('Show the step')}</Button>}
      {stage === 'over' && <Button look="quiet" onClick={() => { ask({ kind: 'test', stepId: onlyStep }); }}>{t('Test again')}</Button>}
    </div>
  );
}
