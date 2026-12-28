import { isDeepStrictEqual } from 'node:util';
import { AppError, expressionSchema, isMailAddress, phrase } from '@sharetable/shared';
import type { AutomationDraft, DraftStep, Expression, Said } from '@sharetable/shared';
import type { Reach } from './reach.ts';
import { kindOf } from './shapes.ts';
import type { Shape } from './shapes.ts';

type DraftMail = Extract<DraftStep, { type: 'sendEmail' }>;
/** The email steps of a draft or a definition, also those inside of groups. */
export const mailStepsIn = ({ steps }: Pick<AutomationDraft, 'steps'>): DraftMail[] => steps.flatMap((step) =>
  (step.type === 'sendEmail' ? [step] : step.type === 'repeat' ? mailStepsIn(step) : step.type === 'conditional' ? step.branches.flatMap(mailStepsIn) : []));

/** For someone without `mail.send`: every email step has to be in the stored draft already, with the same content. Where it stands and its description may change, and it may be gone. */
export function needMailRight(before: AutomationDraft, after: AutomationDraft): void {
  const known = mailStepsIn(before).map(contentOf);
  const changed = mailStepsIn(after).find((step) => !known.some((one) => isDeepStrictEqual(one, contentOf(step))));
  if (changed) throw new AppError('notAllowed', 'Adding or changing an email needs the right “Send emails”, which you don’t have in this base', { path: ['draft', changed.id] });
}
/** Publishing always needs it: another step can decide who gets the email and what is in it. */
export function needRightToPublish(definition: Pick<AutomationDraft, 'steps'>): void {
  const [first] = mailStepsIn(definition);
  if (first) throw new AppError('notAllowed', 'This automation sends emails. Publishing it needs the right “Send emails”, which you don’t have in this base', { path: ['draft', first.id] });
}
const contentOf = ({ description: _, ...content }: DraftMail): Omit<DraftMail, 'description'> => content;

/** What can already be seen in the draft: an address typed by hand that is none, and a value that can never be one. `running/receivers.ts` has the last word. */
export function receiverProblem(expression: Expression, shape: Shape, reach: Reach): Said | null {
  const typed = typedAddresses(expression);
  if (typed.some((one) => !isMailAddress(one))) return phrase('This is not an email address. Separate several with a comma');
  const kind = expression.k === 'text' || expression.k === 'value' ? null : kindOf(shape, reach)?.kind;
  return kind && !['text', 'user', 'other'].includes(kind) ? phrase('Choose a field with an email address or a person') : null;
}
/** Those that have no value from a step in them. */
function typedAddresses(expression: Expression): string[] {
  const VALUE = '\uE000';
  const flat = (one: Expression): string => (one.k === 'text' ? one.parts.map(flat).join('') : one.k === 'value' ? String(one.value ?? '') : VALUE);
  return flat(expression).split(/[,;\r\n]+/).map((one) => one.trim()).filter((one) => one !== '' && !one.includes(VALUE));
}
/** Nothing in it at all, as far as anybody can tell now. */
export const isBlank = (expression: unknown): boolean => { const read = expressionSchema.safeParse(expression).data; return read !== undefined && isFixed(read) && textIn(read).trim() === ''; };
const isFixed = (one: Expression): boolean => one.k === 'value' || (one.k === 'text' && one.parts.every(isFixed));
const textIn = (one: Expression): string => (one.k === 'text' ? one.parts.map(textIn).join('') : one.k === 'value' ? String(one.value ?? '') : '');
