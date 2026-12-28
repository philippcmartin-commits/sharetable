import { t } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { Icon } from '../../parts/Icon.tsx';
import { isGroupStep, TOP } from '../draft/tree.ts';
import type { Level, StepId } from '../draft/tree.ts';
import { useEditing, useScope } from '../editing.ts';
import { branchName } from '../settings/problemWords.ts';
import { AddStep } from './AddStep.tsx';
import { StepCard, TriggerCard } from './StepCard.tsx';
import styles from './Flow.module.css';

/** The automation from top to bottom: what starts it, and its steps. */
export function Flow() {
  const { draft } = useEditing();
  const { numbers } = useScope(null);
  return (
    <div data-flow="" className={styles['flow']}>
      <TriggerCard />
      <Steps steps={draft.steps} level={TOP} label={t('Steps')} numbers={numbers} />
    </div>
  );
}
function Steps({ steps, level, label, numbers }: { steps: readonly DraftStep[]; level: Level; label: string; numbers: ReadonlyMap<StepId, string> }) {
  // Nothing can come after a group, so there is no place for it either.
  const isClosed = steps.some(isGroupStep);
  return (
    <ol aria-label={label} className={styles['steps']}>
      {steps.map((step, index) => (
        <li key={step.id}><AddStep place={{ level, index }} numbers={numbers} isLast={false} /><StepCard step={step} /><Inside step={step} numbers={numbers} /></li>
      ))}
      {isClosed ? null : <li><AddStep place={{ level, index: steps.length }} numbers={numbers} isLast /></li>}
    </ol>
  );
}
/** What is in a group. The branches stand below each other, so it stays readable at any depth and on a phone. */
function Inside({ step, numbers }: { step: DraftStep; numbers: ReadonlyMap<StepId, string> }) {
  const { choose } = useEditing();
  if (step.type === 'repeat') {
    return <div className={styles['group']}><p className={styles['label']}><Icon name="repeat" size={12} />{t('For each entry')}</p><Steps steps={step.steps} level={{ stepId: step.id,
      branch: null }} label={t('Steps for each entry')} numbers={numbers} /></div>;
  }
  if (step.type !== 'conditional') return null;
  return step.branches.map((branch, index) => {
    const isElse = branch.when === null;
    const name = isElse && !branch.name ? t('Otherwise') : branchName(branch, index);
    return (
      <div key={index} className={styles['group']} role="group" aria-label={name}>
        <p className={styles['label']}><button type="button" onClick={() => { choose(step.id); }}>{name}</button>{!isElse && !branch.when?.items.length && <span>{t('no conditions yet')}</span>}</p>
        <Steps steps={branch.steps} level={{ stepId: step.id, branch: index }} label={t('Steps in {name}', { name })} numbers={numbers} />
      </div>
    );
  });
}
