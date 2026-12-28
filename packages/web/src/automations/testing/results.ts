import { t } from '@sharetable/shared';
import type { AutomationDraft, BaseDescription, DraftStep, Id, RunStatus, RunStep, RunView } from '@sharetable/shared';
import { everyStep, findStep } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';

/** What one step did in the last test. In a repeating group it can have run many times. */
export interface StepResult { runs: readonly RunStep[]; status: RunStep['status'] }
const WORST: readonly RunStep['status'][] = ['failed', 'interrupted', 'running', 'succeeded', 'skipped'];
export function resultsOf(run: Pick<RunView, 'steps'>): Map<StepId, StepResult> {
  const found = new Map<StepId, RunStep[]>();
  for (const one of run.steps) found.set(one.stepId, [...found.get(one.stepId) ?? [], one]);
  return new Map([...found].map(([id, runs]) => [id, { runs, status: WORST.find((status) => runs.some((one) => one.status === status)) ?? 'succeeded' }]));
}
/** One line about a table. null: about none in particular. */
export const changeText = (table: string | null, changes: readonly { what: string }[]): string => {
  const all = changes.map(({ what }) => what).join(', ');
  return table === null ? t('it {changes}', { changes: all }) : t('{table}: it {changes}', { table, changes: all });
};
export const isOver = (status: RunStatus): boolean => status !== 'queued' && status !== 'running';
/** On the card: "Done", "Done 3 times", "Failed 1 of 3 times". */
export function resultText({ runs, status }: StepResult): string {
  const times = runs.length;
  const failed = runs.filter((one) => one.status === 'failed').length;
  switch (status) {
    case 'succeeded': return times > 1 ? t('Done {number} times', { number: times }) : t('Done|test');
    case 'failed': return times > 1 ? t('Failed {failed} of {all} times', { failed, all: times }) : t('Failed');
    case 'running': return t('Running');
    case 'skipped': return t('Left out');
    case 'interrupted': return t('Interrupted');
  }
}
/** "Entry 4" for the fourth entry of a repeating group. null: not inside of one. */
export function entryText(path: string): string | null {
  const entry = path.split('/').findLast((part) => /^\d+$/.test(part));
  return entry === undefined ? null : t('Entry {number}', { number: Number(entry) + 1 });
}

const WRITES: Partial<Record<DraftStep['type'], string>> = { createRecord: t('creates records'), updateRecord: t('changes records'), deleteRecord: t('deletes records'), runScript: t('runs a script, which can change anything') };
const testedSteps = (draft: AutomationDraft, stepId: StepId | null): DraftStep[] => {
  const only = stepId === null ? null : findStep(draft, stepId)?.step;
  return stepId === null ? everyStep(draft.steps) : only ? everyStep([only]) : [];
};
/** Whether something in it would reach people if it weren't a test. */
export const wouldTell = (draft: AutomationDraft, stepId: StepId | null): boolean => testedSteps(draft, stepId).some(({ type }) => type === 'sendEmail' || type === 'notify');
/** What a test really changes, by table: a test is no rehearsal. Empty: it only reads. */
export function changesOfTest(draft: AutomationDraft, stepId: StepId | null, base: Pick<BaseDescription, 'tables'>): { table: string | null; what: string }[] {
  const found = new Map<string, { table: string | null; what: string }>();
  for (const step of testedSteps(draft, stepId)) {
    const what = WRITES[step.type];
    if (!what) continue;
    const tableId: Id<'table'> | null = 'tableId' in step ? step.tableId ?? null : null;
    const table = base.tables.find(({ id }) => id === tableId)?.name ?? null;
    found.set(`${table ?? ''} ${what}`, { table, what });
  }
  return [...found.values()];
}
