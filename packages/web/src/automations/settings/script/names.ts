import { t } from '@sharetable/shared';
import type { ScriptStep } from '../../draft/scripts.ts';

export type Inputs = NonNullable<ScriptStep['inputs']>;
const LONGEST = 255;
/** What can stand behind `input.config().` in a script. */
const IN_CODE = /^[A-Za-z_$][\w$]*$/;

/** Why something can't have this name. null: it can. `others`: the names beside it. */
export function inputNameProblem(name: string, others: readonly string[]): string | null {
  if (name === '') return t('Give it a name.');
  if (!IN_CODE.test(name)) return t('A name has only letters from A to Z, digits, _ and $, and no digit at the beginning.');
  // In JavaScript it is no ordinary name, and the value would be lost.
  if (name === '__proto__') return t('JavaScript keeps this name for itself.');
  return others.includes(name) ? t('There is already an input "{name}".', { name }) : null;
}
export function outputNameProblem(name: string, others: readonly string[]): string | null {
  if (name.trim() === '') return t('Give it a name.');
  if (name.length > LONGEST) return t('A name has at most {number} characters.', { number: LONGEST });
  return others.includes(name) ? t('There is already an output "{name}".', { name }) : null;
}
/** "input", "input2", "input3". */
export function freeName(wanted: string, taken: readonly string[]): string {
  for (let number = 1; ; number += 1) { const name = number === 1 ? wanted : `${wanted}${number}`; if (!taken.includes(name)) return name; }
}
/** At the same place in the list. */
export const renamed = (inputs: Inputs, from: string, to: string): Inputs => Object.fromEntries(Object.entries(inputs).map(([name, value]) => [name === from ? to : name, value]));
