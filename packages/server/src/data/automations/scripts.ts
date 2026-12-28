import { isDeepStrictEqual } from 'node:util';
import { AppError, phrase } from '@sharetable/shared';
import type { AutomationDraft, AutomationProblem, DraftStep, Said, Step } from '@sharetable/shared';
import type { Unsaid } from '../../language/said.ts';

export type DraftScript = Extract<DraftStep, { type: 'runScript' }>;
/** The script steps of a draft or a definition, also those inside of groups. */
export const scriptsIn = ({ steps }: Pick<AutomationDraft, 'steps'>): DraftScript[] => steps.flatMap((step) =>
  (step.type === 'runScript' ? [step] : step.type === 'repeat' ? scriptsIn(step) : step.type === 'conditional' ? step.branches.flatMap(scriptsIn) : []));

/**
 * For someone without `script.edit`: every script has to be in the stored draft already, under its ID and with the same content. Where it stands and its description may change,
 * and it may be gone. Everything else in a step counts, also what this version of the program doesn't know.
 */
export function needScriptRight(before: AutomationDraft, after: AutomationDraft): void {
  const [changed] = changedScripts(before, after);
  if (changed) throw new AppError('notAllowed', 'Writing or changing a script needs the right “Scripts”, which you don’t have in this base', { path: ['draft', changed.id] });
}
/** Those that are new in `after` or have another content. */
export function changedScripts(before: AutomationDraft, after: AutomationDraft): DraftScript[] {
  const known = scriptsIn(before).map(contentOf);
  return scriptsIn(after).filter((script) => !known.some((one) => isDeepStrictEqual(one, contentOf(script))));
}
const contentOf = ({ description: _, ...content }: DraftScript): Omit<DraftScript, 'description'> => content;

/** Whatever the draft has in the place of the names. */
export const secretsNamedIn = ({ secretNames }: DraftScript): string[] => (Array.isArray(secretNames) ? secretNames.filter((name): name is string => typeof name === 'string') : []);

/** What is wrong with the settings of a complete script step. Its code is only checked when it runs. `secretProblem`: why it would not get a secret. */
export function scriptProblems({ code, secretNames, outputs }: Extract<Step, { type: 'runScript' }>, secretProblem: (name: string) => Said | null): Unsaid<Pick<AutomationProblem, 'path' | 'message'>>[] {
  return [
    ...(code.trim() === '' ? [{ path: ['code'], message: phrase('Write the code') }] : []),
    ...secretNames.flatMap((name, index) => { const message = secretProblem(name); return message === null ? [] : [{ path: ['secretNames', index], message }]; }),
    ...outputs.flatMap(({ name }, index) => (outputs.findIndex((other) => other.name === name) < index ? [{ path: ['outputs', index], message: phrase('There are two outputs with the name “{name}”', { name }) }] : [])),
  ];
}

const QUOTES = ["'", '"', '`'] as const;
/** Whether the code has one of these names in quotes, as in `getTable('Tasks')`. It can still mean something else. */
export const namesOneOf = ({ code }: DraftScript, names: readonly string[]): boolean =>
  typeof code === 'string' && names.some((name) => QUOTES.some((quote) => code.includes(`${quote}${name.replaceAll('\\', '\\\\').replaceAll(quote, `\\${quote}`)}${quote}`)));
