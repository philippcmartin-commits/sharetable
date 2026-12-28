import { AppError, goThrough, phrase } from '@sharetable/shared';
import type { AnswerCells, Field, Id, Said, StoredCell } from '@sharetable/shared';
import { isEmptyCell } from '../cells/context.ts';
import { validateCell } from '../cells/validate.ts';
import type { Reading } from '../memory/stage.ts';
import { isOffered } from './choices.ts';
import { answerContext } from './conditions.ts';
import type { Plan, Question } from './plan.ts';

export type Sent = Readonly<Record<string, unknown>>;
export interface AnswerRules {
  /** The person can be named here. */ mayName(id: Id<'user'>): boolean;
  /** This file waits for exactly this field, and was sent by the same person or by the same link. */ isWaiting(file: string, fieldId: Id<'field'>): boolean;
  /** Tighter than for people, because strangers send it. */ most?: { characters: number; entries: number; files: number };
}

const refuse = (fieldId: string, message: Said, code: 'invalidValue' | 'notFound' = 'invalidValue'): AppError => new AppError(code, message, { path: ['values', fieldId] });

/**
 * Goes through the questions in their order. An answer to a question that wasn't asked is dropped unread, so it can't change
 * what is asked after it. A question of the form without an answer is empty in the record, whatever the field would begin with otherwise.
 * What was never a question is refused the same way, whatever the reason.
 */
export function readAnswers(stage: Reading, plan: Plan, sent: Sent, rules: AnswerRules): AnswerCells {
  const asked = new Set<string>(plan.questions.map(({ field }) => field.id));
  for (const id of Object.keys(sent)) if (!asked.has(id)) throw refuse(id, phrase('This question is not in the form'));
  let files = 0;
  const { cells } = goThrough(plan.questions, answerContext(stage), (question) => {
    const { config, field } = question;
    const cell = readAnswer(stage, question, Object.hasOwn(sent, field.id) ? sent[field.id] : null, rules);
    if (isEmptyCell(cell) && config.required) throw refuse(field.id, phrase('This question needs an answer'));
    if (field.type === 'attachment' && !isEmptyCell(cell)) files += (cell as string[]).length;
    if (rules.most && files > rules.most.files) throw refuse(field.id, phrase('At most {files} files in one answer', { files: String(rules.most.files) }));
    return cell;
  });
  return { ...Object.fromEntries(plan.questions.map(({ field }) => [field.id, null])), ...cells };
}

function readAnswer(stage: Reading, { field, offer }: Question, value: unknown, rules: AnswerRules): StoredCell {
  if (rules.most) needFewer(field, value, rules.most);
  const cell = checked(field, value);
  const ids = isEmptyCell(cell) ? [] : [cell].flat().map(String);
  if (field.type === 'link' && !ids.every((id) => offer !== null && isOffered(stage, offer, id))) throw refuse(field.id, phrase('This choice does not exist'), 'notFound');
  if ((field.type === 'singleUser' || field.type === 'multiUser') && !ids.every((id) => rules.mayName(id as Id<'user'>))) throw refuse(field.id, phrase('This person does not exist'), 'notFound');
  if (field.type === 'attachment' && !ids.every((id) => rules.isWaiting(id, field.id))) throw refuse(field.id, phrase('This file does not exist'), 'notFound');
  return cell;
}
/** Before anything looks at the single entries. */
function needFewer(field: Field, value: unknown, most: { characters: number; entries: number }): void {
  if (typeof value === 'string' && value.length > most.characters) throw refuse(field.id, phrase('At most {characters} characters', { characters: String(most.characters) }));
  if (Array.isArray(value) && value.length > most.entries) throw refuse(field.id, phrase('At most {entries} entries', { entries: String(most.entries) }));
}
function checked(field: Field, value: unknown): StoredCell {
  try { return validateCell(field, value); } catch (error) {
    if (error instanceof AppError) throw refuse(field.id, error.said);
    throw error;
  }
}
