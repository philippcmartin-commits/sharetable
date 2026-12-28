import type { Id } from '../model/ids.ts';
import type { DraftStep } from './draft.ts';

/** a to z, then aa, ab and so on. */
const letters = (index: number): string => (index < 26 ? '' : letters(Math.floor(index / 26) - 1)) + String.fromCharCode(97 + (index % 26));
/** "2" for the second step, "2.1" for the first one inside of it. With several branches "2b.1" is in the second one. */
export function numbersOf(steps: readonly DraftStep[], above = ''): Map<Id<'step'>, string> {
  return new Map(steps.flatMap((step, index) => {
    const own = `${above}${index + 1}`;
    const inside = step.type === 'repeat' ? [step.steps] : step.type === 'conditional' ? step.branches.map((branch) => branch.steps) : [];
    return [[step.id, own] as const, ...inside.flatMap((level, branch) => [...numbersOf(level, `${own}${inside.length > 1 ? letters(branch) : ''}.`)])];
  }));
}
