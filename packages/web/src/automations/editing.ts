import { createContext, useContext, useMemo } from 'react';
import { t } from '@sharetable/shared';
import type { AutomationDraft, AutomationProblem, BaseDescription, DraftStep } from '@sharetable/shared';
import type { OpenAutomation, OpenState } from './draft/OpenAutomation.ts';
import { changeStep } from './draft/tree.ts';
import type { StepId } from './draft/tree.ts';
import { scopeOf } from './values/scope.ts';
import type { StepResult } from './testing/results.ts';
import type { TestRun } from './testing/TestRun.ts';
import type { Scope } from './values/scope.ts';

/** What the settings on the right are about. null: nothing is chosen. */
export type Chosen = StepId | 'trigger' | null;
export type Question = { kind: 'move'; stepId: StepId } | { kind: 'test'; /** null: the whole automation. */ stepId: StepId | null }
  /** Something with a script or an email goes, and this person can't bring it back. */ | { kind: 'loseStep'; name: string; isEmail: boolean; /** Why they can't. */ why: string; run: () => void } | null;
/** What everything inside of the editor knows. */
export interface Editing {
  base: BaseDescription; open: OpenAutomation; state: OpenState; draft: AutomationDraft;
  chosen: Chosen; choose: (chosen: Chosen) => void;
  /** Opens a window over the editor. */ ask: (question: Question) => void; results: ReadonlyMap<StepId, StepResult>; test: TestRun;
}
export const EditingContext = createContext<Editing | null>(null);
export function useEditing(): Editing {
  const editing = useContext(EditingContext);
  if (!editing) throw new Error('Only inside the editor of an automation');
  return editing;
}
/** What one step can use. null: the trigger. */
export function useScope(stepId: StepId | null): Scope {
  const { draft, base } = useEditing();
  return useMemo(() => scopeOf(draft, stepId, base), [draft, stepId, base]);
}
export const problemsAt = ({ view }: OpenState, stepId: StepId | null): AutomationProblem[] => view.problems.filter((one) => one.stepId === stepId);
/** Changes the settings of one step. `topic`: which setting, so that letters written one after the other are taken back together. */
export function useStepChange<S extends DraftStep>(step: S): (next: Partial<S>, topic: string) => void {
  const { open } = useEditing();
  return (next, topic) => {
    open.change((draft) => changeStep(draft, step.id, (now) => ({ ...now, ...next }) as DraftStep), t('the change of a setting'), `${step.id} ${topic}`);
  };
}
