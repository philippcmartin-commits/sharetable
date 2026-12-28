import { t } from '@sharetable/shared';
import type { AutomationDraft, DraftStep } from '@sharetable/shared';
import { findStep, stepsAt } from '../draft/tree.ts';
import type { Level, Place, StepId } from '../draft/tree.ts';
import { branchName } from '../settings/problemWords.ts';
import { STEP_WORDS } from './stepWords.ts';

export const stepName = (step: DraftStep, numbers: ReadonlyMap<StepId, string>): string => `${numbers.get(step.id) ?? ''} ${step.description || STEP_WORDS[step.type].name}`.trim();
/** Empty for the automation itself. */
function levelName(draft: AutomationDraft, { stepId, branch }: Level, numbers: ReadonlyMap<StepId, string>): string {
  const group = stepId === null ? null : findStep(draft, stepId)?.step;
  if (!group) return '';
  const name = stepName(group, numbers);
  const inside = group.type === 'conditional' && branch !== null ? group.branches[branch] : null;
  return inside && branch !== null ? `${name}, ${inside.when === null && !inside.name ? t('Otherwise') : branchName(inside, branch)}` : name;
}
/** The step before a place and the group around it, by name. */
function around(draft: AutomationDraft, place: Place, numbers: ReadonlyMap<StepId, string>): { step: string; level: string } {
  const before = stepsAt(draft, place.level)?.[place.index - 1];
  return { step: before ? stepName(before, numbers) : '', level: levelName(draft, place.level, numbers) };
}
/** "At the beginning", "After 2 Find records", "In 3 Only if …, Case 1: at the beginning". */
export function placeName(draft: AutomationDraft, place: Place, numbers: ReadonlyMap<StepId, string>): string {
  const { step, level } = around(draft, place, numbers);
  if (level) return step ? t('In {level}: after {step}', { level, step }) : t('In {level}: at the beginning', { level });
  return step ? t('After {step}', { step }) : t('At the beginning');
}
/** The same for the button that adds a step there. */
export function addLabel(draft: AutomationDraft, place: Place, numbers: ReadonlyMap<StepId, string>): string {
  const { step, level } = around(draft, place, numbers);
  if (level) return step ? t('Add a step in {level}: after {step}', { level, step }) : t('Add a step in {level}: at the beginning', { level });
  return step ? t('Add a step after {step}', { step }) : t('Add a step at the beginning');
}
