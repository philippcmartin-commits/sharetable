import type { Id } from '@sharetable/shared';
import { basePlace, goTo } from '../state/place.ts';
import type { StepId } from './draft/tree.ts';

/** The step that the editor opens with, for whoever comes from a run that failed there. It counts once. */
let wanted: { automationId: Id<'automation'>; stepId: StepId } | null = null;
/** `stepId` null: only to the automation. */
export function goToStep(baseId: Id<'base'>, automationId: Id<'automation'>, stepId: StepId | null): void {
  wanted = stepId === null ? null : { automationId, stepId };
  goTo(basePlace(baseId, { part: 'automations', automationId }));
}
export const stepWanted = (automationId: Id<'automation'>): StepId | null => (wanted?.automationId === automationId ? wanted.stepId : null);
export const forgetWanted = (): void => { wanted = null; };
