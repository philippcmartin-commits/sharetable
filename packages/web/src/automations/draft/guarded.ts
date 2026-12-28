import { t } from '@sharetable/shared';
import type { AutomationDraft, DraftStep, ScopedPermission } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { sameContent } from '../../drafts/sameContent.ts';
import { changeStep, everyStep, findStep } from './tree.ts';
import type { StepId } from './tree.ts';

/** Steps that not everybody who builds automations may bring in or change. */
export type Guarded = 'runScript' | 'sendEmail';
type GuardedStep = Extract<DraftStep, { type: Guarded }>;
export const RIGHTS: Readonly<Record<Guarded, ScopedPermission>> = { runScript: 'script.edit', sendEmail: 'mail.send' };
const isGuarded = (step: DraftStep): step is GuardedStep => Object.hasOwn(RIGHTS, step.type);
/** Also for a group with one somewhere inside. */
export const guardedIn = (kinds: readonly Guarded[], ...steps: readonly DraftStep[]): Guarded | null => everyStep(steps).filter(isGuarded).find(({ type }) => kinds.includes(type))?.type ?? null;

export const NEEDS_RIGHT: Readonly<Record<Guarded, string>> = {
  runScript: t('It has a script in it, and you don\'t have the right "Scripts" in this base.'), sendEmail: t('It sends an email, and you don\'t have the right "Send emails" in this base.'),
};
export const NO_RIGHT: Readonly<Record<Guarded, string>> = { runScript: t('You don\'t have the right "Scripts"'), sendEmail: t('You don\'t have the right "Send emails"') };
export const LEFT_OUT: Readonly<Record<Guarded, string>> = {
  runScript: t('A script can\'t be brought back or changed without the right "Scripts". It is as it was saved last, and everything else is saved.'),
  sendEmail: t('An email can\'t be brought back or changed without the right "Send emails". It is as it was saved last, and everything else is saved.'),
};

/** The server saves none that somebody without the right has brought in or changed, nor a script with a secret that isn't shared with them. It names the step. */
export const isStepRefused = (error: unknown): error is ApiError => error instanceof ApiError && error.code === 'notAllowed' && error.path[0] === 'draft';
/** Of which kind the refused one is. null: nothing like that was refused. */
export function refusedKind(error: unknown, draft: AutomationDraft): Guarded | null {
  const step = isStepRefused(error) ? findStep(draft, error.path[1] as StepId)?.step : undefined;
  return step && isGuarded(step) ? step.type : null;
}
/** The draft with only those steps of these kinds that are stored, and with their content. Everything else in it stays, also the notes at them. `only`: the others stay as they are. */
export function withStored(draft: AutomationDraft, stored: AutomationDraft, kinds: readonly Guarded[], only: StepId | null = null): AutomationDraft {
  const ofKind = ({ steps }: AutomationDraft): GuardedStep[] => everyStep(steps).filter(isGuarded).filter(({ type }) => kinds.includes(type));
  const known = new Map(ofKind(stored).map((step) => [step.id, step]));
  return ofKind(draft).filter(({ id }) => only === null || id === only).reduce((now, step) => {
    const before = known.get(step.id);
    const kept = before && { ...before, description: step.description };
    return kept && sameContent(kept, step) ? now : changeStep(now, step.id, () => kept ?? null);
  }, draft);
}
