import { t } from '@sharetable/shared';
import type { AutomationProblem, DraftBranch, DraftStep } from '@sharetable/shared';

export const branchName = ({ name }: DraftBranch, index: number): string => name || t('Case {number}', { number: index + 1 });
/** The name of an input can be "list" or "code" too, and the server's words would be about that then. */
const inputWords = (name: string, inputs: Readonly<Record<string, unknown>>, text: string): string => (inputs[name] ? t('Input "{name}": {text}', { name, text }) : t('The input "{name}" has no value yet', { name }));
/** What is missing, in words that fit the screen. The server only knows the place, and says the same of a condition that is half-written as of none. */
export function problemWords({ path, message }: AutomationProblem, step: DraftStep | null): string {
  const isHalf = path.indexOf('items') > 0;
  const text = isHalf ? t('A condition is not complete') : message;
  const [first, index] = path;
  if (step?.type === 'runScript' && first === 'inputs' && index !== undefined) return inputWords(String(index), step.inputs ?? {}, text);
  if (first !== 'branches' || typeof index !== 'number' || step?.type !== 'conditional') return text;
  const branch = step.branches[index];
  return branch ? t('{name}: {text}', { name: branchName(branch, index), text }) : text;
}
