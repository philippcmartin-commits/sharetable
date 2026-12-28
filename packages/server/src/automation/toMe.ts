import { AppError } from '@sharetable/shared';
import type { Id, RunSettings } from '@sharetable/shared';
import { runIn } from '../data/automations/history.ts';
import { storedMailServer } from '../data/mail/server.ts';
import { queueStepMail, testedMail } from '../data/mail/stepMails.ts';
import { accountAddress } from '../data/mail/stepReceivers.ts';
import type { RecordStore } from '../data/records/store.ts';

interface Asked { baseId: Id<'base'>; runId: Id<'run'>; userId: Id<'user'>; /** Of the step. */ path: string }
/** The email of a test, to whoever asks for it and to nobody else, whatever the step says. It counts like any other. */
export function sendToMe({ store: { db, nowMs }, limits }: { store: Pick<RecordStore, 'db' | 'nowMs'>; limits: RunSettings }, { baseId, runId, userId, path }: Asked): void {
  const automationId = runIn(db, baseId, runId)['automation_id'] as Id<'automation'>;
  const letter = testedMail(db, runId, path);
  if (!letter) throw new AppError('conflict', 'This email is not kept any more. Test the step again');
  if (!storedMailServer(db)) throw new AppError('conflict', 'No mail server is entered');
  const name = accountAddress(db, userId)?.name;
  if (name === undefined) throw new AppError('notAllowed', 'Only people can do this');
  const over = queueStepMail(db, nowMs, limits, { runId, path, automationId, recordId: null, baseId, by: userId, purpose: 'toMe', to: [{ userId, name }], cc: [], replyTo: null, letter });
  if (over) throw new AppError('tooManyRequests', 'Too many emails were sent. Try again later');
}
