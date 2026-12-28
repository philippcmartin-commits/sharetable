import type { DraftStep, RunStep, RunView, StepStatus } from '@sharetable/shared';
import { findStep, levelsIn } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';
import { isObject } from '../readable/cells.ts';
import type { Base, Names } from '../readable/cells.ts';
import { shortOf } from '../readable/lines.ts';
import { isOver } from '../testing/results.ts';

type Ran = Pick<RunView, 'steps' | 'onlyStep' | 'definition' | 'status'>;
/** What a run did, by place. The steps themselves come from the automation as it was then. */
export interface RunTree {
  at: ReadonlyMap<string, RunStep>; /** Of each repeating group: its entries by number, with the worst that happened in them. */ rounds: ReadonlyMap<string, ReadonlyMap<number, StepStatus>>;
  isOver: boolean; /** Only this step was tested. */ only: StepId | null;
}
const WORST: readonly StepStatus[] = ['failed', 'interrupted', 'running', 'succeeded', 'skipped'];
const worse = (a: StepStatus | undefined, b: StepStatus): StepStatus => (a !== undefined && WORST.indexOf(a) <= WORST.indexOf(b) ? a : b);
const isRound = (part: string): boolean => /^\d+$/.test(part);
export function treeOf({ steps, onlyStep, status }: Ran): RunTree {
  const rounds = new Map<string, Map<number, StepStatus>>();
  for (const { path, status: how } of steps) {
    const parts = path.split('/');
    parts.forEach((part, index) => {
      if (!isRound(part)) return;
      const group = parts.slice(0, index).join('/');
      const found = rounds.get(group) ?? new Map<number, StepStatus>();
      rounds.set(group, found.set(Number(part), worse(found.get(Number(part)), how)));
    });
  }
  return { at: new Map(steps.map((one) => [one.path, one])), rounds, isOver: isOver(status), only: onlyStep };
}
const holds = (step: DraftStep, id: StepId): boolean => step.id === id || levelsIn(step).some(({ steps }) => steps.some((one) => holds(one, id)));
/** In the test of one step only that one is shown, and the groups around it. */
export const shownIn = (steps: readonly DraftStep[], { only }: RunTree): readonly DraftStep[] => (only === null || steps.length === 0 ? steps : steps.filter((step) => holds(step, only) || findAbove(steps, only) === null));
/** The step of this level that has it inside. null: this level is inside of the step itself. */
const findAbove = (steps: readonly DraftStep[], id: StepId): DraftStep | null => steps.find((step) => holds(step, id)) ?? null;

interface Round { index: number; status: StepStatus; /** What the entry is called. null: that wasn't kept. */ name: string | null }
/** The entries of a repeating group. What went wrong comes first, then in their order. `rest`: entries that it didn't get to. */
export function roundsOf(path: string, { at, rounds }: RunTree, base: Base, names: Names): { rounds: Round[]; rest: number } {
  const input = at.get(path)?.input;
  const items = isObject(input) && Array.isArray(input['items']) ? input['items'] as unknown[] : null;
  const nameOf = (index: number): string | null => { const item = items?.[index]; return typeof item === 'string' ? names.get(item) ?? item : typeof item === 'number' ? String(item) : shortOf(item, base); };
  const found = [...rounds.get(path) ?? []].map(([index, status]): Round => ({ index, status, name: nameOf(index) }));
  const isBad = ({ status }: Round): number => (status === 'failed' || status === 'interrupted' ? 0 : 1);
  return { rounds: found.toSorted((a, b) => isBad(a) - isBad(b) || a.index - b.index), rest: Math.max(0, (items?.length ?? 0) - found.length) };
}
/** null: it wasn't reached. A repeating group that was stopped has no line of its own, only its entries have. */
export const statusAt = (path: string, { at, rounds, isOver: isRunOver }: RunTree): StepStatus | null => at.get(path)?.status ?? (rounds.has(path) ? (isRunOver ? 'interrupted' : 'running') : null);
/** The case that a condition took. null: none, or it isn't known. */
export function branchTaken(path: string, { at, only }: RunTree, step: DraftStep): number | null {
  const output = at.get(path)?.output;
  if (isObject(output) && typeof output['branch'] === 'number') return output['branch'];
  // Around a step that was tested alone nothing was decided, but the step has its place in one of the cases.
  const inside = only === null ? undefined : levelsIn(step).find(({ steps }) => steps.some((one) => holds(one, only)));
  return inside?.level.branch ?? null;
}

/** Where a run ended without reaching its end. The groups around the step failed too, but only because of it. null: no step is to blame. */
export function failureIn(steps: readonly RunStep[]): RunStep | null {
  const depth = ({ path }: RunStep): number => path.split('/').length;
  return steps.filter(({ status }) => status === 'failed' || status === 'interrupted').toSorted((a, b) => depth(b) - depth(a))[0] ?? null;
}
/** A script that was stopped in the middle. Nobody knows which part of it has happened. */
export const hasHalfScript = ({ steps, definition }: Pick<RunView, 'steps' | 'definition'>): boolean =>
  steps.some(({ status, stepId }) => status === 'interrupted' && findStep(definition, stepId)?.step.type === 'runScript');
/** The groups around a place, from the outside in, each with the entry that leads there. */
export const roundsTo = (path: string): { group: string; index: number }[] => {
  const parts = path.split('/');
  return parts.flatMap((part, index) => (isRound(part) ? [{ group: parts.slice(0, index).join('/'), index: Number(part) }] : []));
};
