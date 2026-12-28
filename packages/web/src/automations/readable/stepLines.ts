import { t } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { branchName } from '../settings/problemWords.ts';
import type { Scope } from '../values/scope.ts';
import { NO_NAMES, isObject } from './cells.ts';
import type { Names } from './cells.ts';
import { casesLines } from './conditionLines.ts';
import { linesOf } from './lines.ts';
import type { Line } from './lines.ts';

/** What the server keeps of a long value: its first characters as JSON. */
interface Cut { cut: true; /** Characters of the whole value. */ length: number; start: string }
export const cutOf = (value: unknown): Cut | null =>
  (isObject(value) && value['cut'] === true && typeof value['length'] === 'number' && typeof value['start'] === 'string' ? value as unknown as Cut : null);

/** The settings of a step with their values, for people. */
export const inputLines = (step: DraftStep, input: unknown, scope: Scope, names: Names = NO_NAMES): Line[] =>
  (step.type === 'conditional' ? casesLines(step, input, scope, names) : null) ?? linesOf(input, scope.base, names);
/** What a step gave to later ones. */
export function outputLines(step: DraftStep, output: unknown, scope: Scope, names: Names = NO_NAMES): Line[] {
  if (step.type !== 'conditional' || !isObject(output) || !('branch' in output)) return linesOf(output, scope.base, names);
  const { branch: index } = output;
  const branch = typeof index === 'number' ? step.branches[index] : undefined;
  if (!branch) return [{ name: t('Case'), text: t('none, so nothing was done'), inside: [] }];
  return [{ name: t('Case'), text: branch.when === null && !branch.name ? t('Otherwise') : branchName(branch, Number(index)), inside: [] }];
}
