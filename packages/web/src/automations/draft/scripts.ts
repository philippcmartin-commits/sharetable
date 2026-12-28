import { t } from '@sharetable/shared';
import type { AutomationDraft, DraftStep } from '@sharetable/shared';
import { NO_RIGHT, guardedIn, isStepRefused } from './guarded.ts';
import type { Guarded } from './guarded.ts';
import { changeStep, everyStep } from './tree.ts';
import type { StepId } from './tree.ts';

export type ScriptStep = Extract<DraftStep, { type: 'runScript' }>;
const scriptsIn = (steps: readonly DraftStep[]): ScriptStep[] => everyStep(steps).filter((step) => step.type === 'runScript');
/** Why this person can't bring a step back once it is gone. `locked`: scripts with a secret that isn't shared with them. null: they can. */
export function whyGoneForGood(step: DraftStep, closed: readonly Guarded[], locked: readonly StepId[]): string | null {
  const kind = guardedIn(closed, step);
  if (kind !== null) return NO_RIGHT[kind];
  if (closed.includes('runScript')) return null;
  return scriptsIn([step]).some(({ id }) => locked.includes(id)) ? t('It uses a secret that isn\'t shared with you') : null;
}
/** For a copy: whoever may use the secrets has to choose them again. The same draft if there is nothing to take out. */
export const withoutLockedSecrets = (draft: AutomationDraft, locked: readonly StepId[]): AutomationDraft =>
  locked.reduce((now, id) => changeStep(now, id, (step) => (step.type === 'runScript' ? { ...step, secretNames: [] } : step)), draft);
export const COPIED_WITHOUT_SECRETS = t('The copy has none of the secrets that its script used, because they aren\'t shared with you.');

/** Because of a secret only this one script is refused. null: it is about all scripts. */
export const refusedForSecret = (error: unknown): StepId | null => (isStepRefused(error) && error.path[2] === 'secretNames' ? error.path[1] as StepId : null);
