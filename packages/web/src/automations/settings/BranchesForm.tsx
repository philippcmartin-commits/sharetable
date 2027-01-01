import { t } from '@toastable/shared';
import type { DraftBranch, DraftStep } from '@toastable/shared';
import { Button } from '../../parts/Button.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { sayWithUndo } from '../../drafts/sayWithUndo.ts';
import { say } from '../../parts/Toasts.tsx';
import { StepConditions } from '../conditions/StepConditions.tsx';
import { newBranch } from '../draft/newStep.ts';
import { guardedIn } from '../draft/guarded.ts';
import { useEditing, useScope, useStepChange } from '../editing.ts';
import { useStepMenu } from '../steps/useStepMenu.ts';
import { branchName } from './problemWords.ts';
import styles from './Settings.module.css';

const MOST = 50;
/** The cases of a group, asked from top to bottom. The last one can be "otherwise". */
export function BranchesForm({ step }: { step: Extract<DraftStep, { type: 'conditional' }> }) {
  const { base, open, ask } = useEditing();
  const { whyGone, closed } = useStepMenu();
  const scope = useScope(step.id);
  const change = useStepChange(step);
  const { branches } = step;
  const hasElse = branches.at(-1)?.when === null;
  const put = (index: number, next: Partial<DraftBranch>, topic: string): void => { change({ branches: branches.map((one, at) => (at === index ? { ...one, ...next } : one)) }, `${index} ${topic}`); };
  const move = (index: number, by: 1 | -1): void => { const branch = branches[index]; if (branch) change({ branches: branches.toSpliced(index, 1).toSpliced(index + by, 0, branch) }, 'order'); };
  const removeNow = (index: number, isForGood: boolean): void => {
    change({ branches: branches.toSpliced(index, 1) }, `remove-${Date.now()}`);
    if (isForGood) say(t('The case was removed, with its steps.')); else sayWithUndo(t('The case was removed, with its steps.'), open);
  };
  const remove = (index: number): void => {
    const branch = branches[index];
    if (!branch) return;
    const why = branch.steps.map(whyGone).find((one) => one !== null);
    if (why) ask({ kind: 'loseStep', name: branchName(branch, index), why, isEmail: guardedIn(closed, ...branch.steps) === 'sendEmail', run: () => { removeNow(index, true); } }); else removeNow(index, false);
  };
  return (
    <>
      <p className={styles['note']}>{t('The cases are asked from top to bottom. Only the steps of the first one that is true run.')}</p>
      {branches.map((branch, index) => {
        const isElse = branch.when === null;
        const name = branchName(branch, index);
        const isLastOne = branches.length === 1;
        return (
          <section key={index} className={styles['branch']} aria-label={name}>
            <div className={styles['name']}>
              <h3>{isElse ? t('Otherwise') : t('Case {number}', { number: index + 1 })}</h3>
              <MenuButton label={t('More about {name}', { name })} items={[
                { label: t('Move up'), icon: 'arrowUp', onSelect: () => { move(index, -1); }, why: index === 0 ? t('It is the first one.') : isElse ? t('"Otherwise" is always the last case.') : undefined },
                { label: t('Move down'), icon: 'arrowDown', onSelect: () => { move(index, 1); },
                  why: index === branches.length - 1 ? t('It is the last one.') : branches[index + 1]?.when === null ? t('"Otherwise" is always the last case.') : undefined },
                { label: t('Remove'), icon: 'trash', danger: true, line: true, onSelect: () => { remove(index); }, why: isLastOne ? t('A group needs one case. Delete the whole step instead.') : undefined },
              ]} />
            </div>
            <TextField label={t('Name')} value={branch.name ?? ''} maxLength={200} placeholder={isElse ? t('Otherwise') : t('Case {number}', { number: index + 1 })} autoComplete="off"
              onChange={(text) => { put(index, { name: text }, 'name'); }} />
            {isElse ? <p className={styles['note']}>{t('Runs if none of the cases above is true.')}</p>
              : <StepConditions base={base} scope={scope} group={branch.when} onChange={(when) => { put(index, { when }, 'when'); }} />}
          </section>
        );
      })}
      <div className={styles['line']}>
        <Button icon="plus" disabled={branches.length >= MOST}
          onClick={() => { change({ branches: branches.toSpliced(hasElse ? -1 : branches.length, 0, newBranch()) }, `add-${Date.now()}`); }}>{t('Another case')}</Button>
        {!hasElse && <Button icon="plus" disabled={branches.length >= MOST}
          onClick={() => { change({ branches: [...branches, { ...newBranch(), when: null }] }, `add-${Date.now()}`); }}>{t('Otherwise')}</Button>}
      </div>
    </>
  );
}
