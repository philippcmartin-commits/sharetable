import type { AutomationDraft, DraftStep, Id } from '@sharetable/shared';

export type StepId = Id<'step'>;
/** One list of steps: that of the automation itself (`stepId` null), of a branch, or of a repeating group (`branch` null). */
export interface Level { stepId: StepId | null; branch: number | null }
/** In front of the step that has this index now. The number of steps: at the end. */
export interface Place { level: Level; index: number }
export const TOP: Level = { stepId: null, branch: null };

export const sameLevel = (a: Level, b: Level): boolean => a.stepId === b.stepId && a.branch === b.branch;
export const isGroupStep = (step: Pick<DraftStep, 'type'>): boolean => step.type === 'conditional' || step.type === 'repeat';

/** The lists of steps inside a step, from top to bottom. */
export function levelsIn(step: DraftStep): { level: Level; steps: DraftStep[] }[] {
  if (step.type === 'repeat') return [{ level: { stepId: step.id, branch: null }, steps: step.steps }];
  if (step.type === 'conditional') return step.branches.map(({ steps }, branch) => ({ level: { stepId: step.id, branch }, steps }));
  return [];
}
/** Every step, in the order in which they stand on the screen. */
export const everyStep = (steps: readonly DraftStep[]): DraftStep[] => steps.flatMap((step) => [step, ...levelsIn(step).flatMap((inside) => everyStep(inside.steps))]);

/** Where a step is, and the groups around it from the outside in. */
interface Found { step: DraftStep; place: Place; around: DraftStep[] }
export function findStep(draft: AutomationDraft, id: StepId): Found | null {
  const look = (steps: readonly DraftStep[], level: Level, around: DraftStep[]): Found | null => {
    for (const [index, step] of steps.entries()) {
      if (step.id === id) return { step, place: { level, index }, around };
      for (const inside of levelsIn(step)) {
        const found = look(inside.steps, inside.level, [...around, step]);
        if (found) return found;
      }
    }
    return null;
  };
  return look(draft.steps, TOP, []);
}
export function stepsAt(draft: AutomationDraft, { stepId, branch }: Level): readonly DraftStep[] | null {
  if (stepId === null) return draft.steps;
  const group = findStep(draft, stepId)?.step;
  return group ? levelsIn(group).find(({ level }) => level.branch === branch)?.steps ?? null : null;
}

/** Another draft in which this step is another one. null: it is gone, with everything in it. What hasn't changed stays the same object. */
export function changeStep(draft: AutomationDraft, id: StepId, change: (step: DraftStep) => DraftStep | null): AutomationDraft {
  const go = (steps: DraftStep[]): DraftStep[] => {
    const next = steps.flatMap((step) => { const after = step.id === id ? change(step) : inside(step); return after ? [after] : []; });
    return next.length === steps.length && next.every((step, index) => step === steps[index]) ? steps : next;
  };
  const inside = (step: DraftStep): DraftStep => {
    if (step.type === 'repeat') { const steps = go(step.steps); return steps === step.steps ? step : { ...step, steps }; }
    if (step.type !== 'conditional') return step;
    const branches = step.branches.map((branch) => { const steps = go(branch.steps); return steps === branch.steps ? branch : { ...branch, steps }; });
    return branches.every((branch, index) => branch === step.branches[index]) ? step : { ...step, branches };
  };
  const steps = go(draft.steps);
  return steps === draft.steps ? draft : { ...draft, steps };
}
export function insertStep(draft: AutomationDraft, step: DraftStep, { level, index }: Place): AutomationDraft {
  if (level.stepId === null) return { ...draft, steps: draft.steps.toSpliced(index, 0, step) };
  return changeStep(draft, level.stepId, (group) => {
    if (group.type === 'repeat') return { ...group, steps: group.steps.toSpliced(index, 0, step) };
    if (group.type !== 'conditional') return group;
    return { ...group, branches: group.branches.map((branch, at) => (at === level.branch ? { ...branch, steps: branch.steps.toSpliced(index, 0, step) } : branch)) };
  });
}
export const removeStep = (draft: AutomationDraft, id: StepId): AutomationDraft => changeStep(draft, id, () => null);
