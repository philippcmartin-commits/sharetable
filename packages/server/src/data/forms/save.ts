import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { waitsFor } from '../attachments/waiting.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { createIn } from '../records/create.ts';
import { readAnswers } from './answers.ts';
import type { AnswerRules, Sent } from './answers.ts';
import type { FormId } from './find.ts';
import type { Plan } from './plan.ts';

/** Where the record comes from. Both stand in its history, and the form starts automations. */
interface Origin { formId: FormId; formLinkId?: Id<'formLink'> }

/** One answer becomes one record, inside a transaction that is already open. `gate`: from `gateFor`. */
export function saveAnswer(stage: Stage, gate: Gate, plan: Plan, origin: Origin, sent: Sent, rules: Omit<AnswerRules, 'isWaiting'>): Id<'record'> {
  if (plan.lacks) throw new AppError('notAllowed', 'This form needs a field that you cannot fill in, or that does not exist any more');
  const isWaiting = (file: string, fieldId: Id<'field'>): boolean => waitsFor(stage.db, { id: file, fieldId, gate });
  const cells = { ...readAnswers(stage, plan, sent, { ...rules, isWaiting }), ...plan.fixed };
  try {
    const [id] = createIn(stage, gate, { tableId: plan.tableId, records: [{ fields: cells }], ...origin, mayBeUnseen: true });
    if (!id) throw new Error('The answer became no record');
    return id;
  } catch (error) {
    // The place in the record is a place in the answers for whoever sent them. Of a field that wasn't asked it says nothing.
    if (!(error instanceof AppError) || !error.path) throw error;
    const fieldId = String(error.path.at(-1));
    throw new AppError(error.code, error.said, plan.questions.some(({ field }) => field.id === fieldId) ? { path: ['values', fieldId] } : {});
  }
}
