import type { Id, Step } from '@toastable/shared';
import { isByStranger } from '../../data/automations/sent.ts';
import { storedMailServer } from '../../data/mail/server.ts';
import { queueStepMail, shownReceiver } from '../../data/mail/stepMails.ts';
import { StepFailure } from './failures.ts';
import { markedBlocks, piecesOf, written } from './marked.ts';
import { eachOnce, receiversIn } from './receivers.ts';
import type { Doing, Result } from './steps.ts';

/** What a step that sends something has to ask. */
export interface Sending {
  /** Whether this person may let automations of the base send emails, now. */ maySend(userId: Id<'user'>, baseId: Id<'base'>): boolean;
  /** Emails wait. Called after they are saved. */ mailsWait(): void;
  /** These people have something new in their inbox. */ told(people: readonly Id<'user'>[]): void;
}
/** For a runner that has no mail server and no people. */
export const sendsNothing: Sending = { maySend: () => false, mailsWait: () => {}, told: () => {} };

const LONGEST_SUBJECT = 300;
const oneLine = (text: string): string => {
  const letters = [...text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()];
  return letters.length > LONGEST_SUBJECT ? `${letters.slice(0, LONGEST_SUBJECT).join('')}…` : letters.join('');
};

/** Only puts the email into the queue, in one transaction with the result, so it goes out once. `src/mail` hands it over afterwards. A test sends nothing and shows it. */
export function sendEmail(step: Extract<Step, { type: 'sendEmail' }>, doing: Doing): Result<'sendEmail'> {
  const { scope, store: { db }, run, limits, sending, path } = doing;
  const shown: Record<string, unknown> = {};
  doing.input = shown;
  const said = (name: 'to' | 'cc' | 'replyTo' | 'subject' | 'text') => {
    const setting = step[name];
    if (setting === null) return [];
    const pieces = piecesOf(setting, scope);
    shown[name] = written(pieces);
    return pieces;
  };
  for (const name of ['to', 'cc', 'replyTo'] as const) said(name);
  const subject = oneLine(written(said('subject')));
  const body = markedBlocks(said('text'), doing.address());

  const [to = [], cc = []] = eachOnce([receiversIn(step.to, 'To', scope, doing.store), step.cc ? receiversIn(step.cc, 'Copy to', scope, doing.store) : []]);
  const answers = step.replyTo ? receiversIn(step.replyTo, 'Answers go to', scope, doing.store) : [];
  if (to.length === 0) throw new StepFailure('Nobody is in “To”.');
  if (answers.length > 1) throw new StepFailure('“Answers go to” takes one address.');
  if (subject === '') throw new StepFailure('The subject is empty.');
  const count = to.length + cc.length;
  const { mailReceivers } = limits();
  if (count > mailReceivers) throw new StepFailure(`This email would go to ${count} receivers. The most is ${mailReceivers}, which somebody who manages the settings can change.`);
  const replyTo = answers[0] ?? null;
  const output = { sent: !run.isTest, count, to: to.map(shownReceiver), cc: cc.map(shownReceiver), replyTo: replyTo && shownReceiver(replyTo), subject, body };

  if (!run.isTest) {
    if (!storedMailServer(db)) throw new StepFailure('No mail server is entered. Somebody who manages the settings can enter one under “Users and settings”, “Email”.');
    // Whoever published it answers for it. Closing a stolen account or taking the right away ends its emails too.
    if (run.by === null || !sending.maySend(run.by, doing.baseId)) throw new StepFailure('Whoever published this automation may not send emails any more. Somebody with the right “Send emails” has to publish it again.');
  }
  const over = queueStepMail(db, doing.store.nowMs, limits(), {
    runId: run.id, path, automationId: run.automationId, recordId: run.recordId, byStranger: isByStranger(db, run.cause), baseId: doing.baseId, by: run.by, purpose: run.isTest ? 'test' : 'send',
    to, cc, replyTo, letter: { senderName: run.automationName, subject, body },
  }, () => { doing.save(output); });
  if (over) {
    const most = over.per === 'hour' ? `This automation may send ${over.limit} emails in an hour`
      : over.byStranger ? `What people without an account send by link may cause ${over.limit} emails in a day, which is half of what all automations may send`
      : `All automations together may send ${over.limit} emails in a day`;
    throw new StepFailure(`${most}, and this one would be more. Somebody who manages the settings can change that.`);
  }
  if (!run.isTest) sending.mailsWait();
  return { output, saved: true };
}
