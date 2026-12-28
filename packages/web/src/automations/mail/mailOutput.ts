import { t } from '@sharetable/shared';
import type { Block, MailReceiver, StepMail } from '@sharetable/shared';
import { mailProblemText } from '../../admin/EmailProblems.ts';
import { isObject } from '../readable/cells.ts';

export interface MailOutput { sent: boolean; to: MailReceiver[]; cc: MailReceiver[]; replyTo: MailReceiver | null; subject: string; body: Block[] }
/** null: a long one was cut for the history, or it is from another version. It is shown like any other value then. */
export function mailIn(output: unknown): MailOutput | null {
  if (!isObject(output) || !Array.isArray(output['to']) || !Array.isArray(output['cc']) || !Array.isArray(output['body']) || typeof output['subject'] !== 'string') return null;
  return output as unknown as MailOutput;
}
/** Of a person their name: the address of their account isn't for everybody who reads the history. */
export const receiverText = ({ address, name }: MailReceiver): string => address ?? name ?? '';
export function mailStateText({ state, problem }: Pick<StepMail, 'state' | 'problem'>): string {
  switch (state) {
    case 'waiting': return t('Waiting');
    case 'sent': return t('Sent|an email');
    case 'failed': return problem === null ? t('Failed') : t('Failed: {why}', { why: mailProblemText(problem, null) });
    case 'skipped': return t('Not sent: the mail server or the account was removed');
    case 'unknown': return t('Unknown: {why}', { why: mailProblemText('unconfirmed', null) });
  }
}
