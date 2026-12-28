import type { AwakeState, BackupsAnswer, NetworkAnswer } from '@sharetable/shared';
import { isSettled } from '../admin/networkForm.ts';
import type { Purpose } from '../state/place.ts';

export type StepName = 'account' | 'others' | 'awake' | 'backups' | 'workspace';
/** `begun`: something was set, but nobody can say yet that it works. */
export type StepState = 'open' | 'begun' | 'done';
/** What the server says now. Nothing about the steps themselves is stored, so they are right too when somebody changes a setting elsewhere. */
export interface Facts { network: NetworkAnswer; backups: BackupsAnswer; awake: AwakeState; /** null: not known yet. */ workspaces: number | null }

/** `mayManageUsers`: a workspace can be created only by whoever may. */
export const stepsFor = (purpose: Purpose, mayManageUsers: boolean): StepName[] => [
  'account', ...(purpose === 'me' ? [] : ['others'] as const), ...(purpose === 'always' ? ['awake'] as const : []), 'backups', ...(mayManageUsers ? ['workspace'] as const : []),
];
export function stateOf(step: StepName, { network, backups, awake, workspaces }: Facts): StepState {
  switch (step) {
    case 'account': return 'done';
    case 'others': return network.network.kind === 'off' ? 'open' : isSettled(network) && network.joinLink !== null ? 'done' : 'begun';
    case 'awake': return awake === 'off' ? 'open' : awake === 'on' ? 'done' : 'begun';
    // A folder alone is no backup: the first good copy is.
    case 'backups': return backups.folders.length === 0 ? 'open' : backups.folders.some(({ lastGood, problem }) => lastGood !== null && problem === null) ? 'done' : 'begun';
    case 'workspace': return (workspaces ?? 0) > 0 ? 'done' : 'open';
  }
}
/** The step to show. Without one in the address, or with one that isn't among them: the first after the account. */
export const stepAt = (steps: readonly StepName[], wanted: string | null): StepName | 'end' =>
  (wanted === 'end' ? 'end' : steps.find((step) => step === wanted && step !== 'account') ?? steps[1] ?? 'end');
/** After the last one comes the overview of all. */
export const stepAfter = (steps: readonly StepName[], step: StepName): StepName | 'end' => steps[steps.indexOf(step) + 1] ?? 'end';
export const stepBefore = (steps: readonly StepName[], step: StepName | 'end'): StepName | null => {
  const before = step === 'end' ? steps.at(-1) : steps[steps.indexOf(step) - 1];
  return before === undefined || before === 'account' ? null : before;
};
